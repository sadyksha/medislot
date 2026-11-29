import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { recordAudit } from '../../common/audit/record-audit';
import type { AuthUser } from '../../common/auth';
import { Booking, Clinic, Doctor, Patient } from '../../database/entities';
import { BookingSource, BookingStatus } from '../../database/enums';
import { findLinkedDoctor } from '../doctors/linked-doctor';
import {
  ACTIVE_SLOT_INDEX,
  generateBookingReference,
  isDuplicateKeyError,
} from '../public-booking/public-booking.service';
import { clinicClock, isIsoDate, parseClock, toDbClock } from '../slots/clock';
import { NotificationsService } from '../notifications/notifications.service';
import { SlotsService } from '../slots/slots.service';
import {
  canProgressTo,
  escapeLike,
  isOpenForChange,
  isPastDate,
  listRangeProblem,
} from './booking-rules';
import {
  CancelBookingDto,
  CreateAdminBookingDto,
  ListBookingsQueryDto,
  RescheduleBookingDto,
  UpdateBookingStatusDto,
} from './dto/bookings.dto';

const SLOT_TAKEN = 'This time slot is no longer available. Please choose another time.';

/** Staff-side booking management: list, progress, cancel, and reschedule (owner: Urja). */
@Injectable()
export class BookingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly slotsService: SlotsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** Staff list. Pass scopeDoctorId to restrict it to one doctor (the Doctor Portal). */
  async list(clinicId: string, query: ListBookingsQueryDto, scopeDoctorId?: string) {
    const clinic = await this.findClinic(clinicId);
    const today = clinicClock(clinic.timezone, new Date()).date;

    const hasRange = query.from !== undefined || query.to !== undefined;
    if (hasRange && (query.from === undefined || query.to === undefined)) {
      throw new BadRequestException('from and to must be sent together');
    }
    if (hasRange && query.date !== undefined) {
      throw new BadRequestException('Send either date, or from and to, not both');
    }
    const from = query.from ?? query.date ?? today;
    const to = query.to ?? query.date ?? today;
    const problem = listRangeProblem(from, to);
    if (problem) throw new BadRequestException(problem);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const qb = this.dataSource
      .getRepository(Booking)
      .createQueryBuilder('b')
      .innerJoinAndSelect('b.doctor', 'd')
      .innerJoinAndSelect('b.patient', 'p')
      .where('b.clinicId = :clinicId', { clinicId })
      .andWhere('b.bookingDate BETWEEN :from AND :to', { from, to });

    if (scopeDoctorId) qb.andWhere('b.doctorId = :scopeDoctorId', { scopeDoctorId });
    if (query.doctorId) qb.andWhere('b.doctorId = :doctorId', { doctorId: query.doctorId });
    if (query.status) qb.andWhere('b.status = :status', { status: query.status });

    const term = query.q?.trim();
    if (term) {
      const pattern = `%${escapeLike(term)}%`;
      qb.andWhere('(p.fullName LIKE :pattern OR p.phone LIKE :pattern OR b.bookingReference LIKE :pattern)', {
        pattern,
      });
    }

    const [rows, total] = await qb
      .orderBy('b.bookingDate', 'ASC')
      .addOrderBy('b.startTime', 'ASC')
      .addOrderBy('b.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return {
      items: rows.map(toBookingView),
      total,
      page,
      pageSize,
      timezone: clinic.timezone,
    };
  }

  async get(clinicId: string, id: string, scopeDoctorId?: string) {
    const booking = await this.dataSource.getRepository(Booking).findOne({
      where: { id, clinicId, ...(scopeDoctorId ? { doctorId: scopeDoctorId } : {}) },
      relations: { doctor: true, patient: true },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    return toBookingView(booking);
  }

  /** Moves a booking one step through the visit: arrived, in session, completed, or no-show. */
  async updateStatus(
    clinicId: string,
    id: string,
    dto: UpdateBookingStatusDto,
    actor: AuthUser,
    ip: string | null,
    scopeDoctorId?: string,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const booking = await this.lockBooking(manager, clinicId, id, scopeDoctorId);
      if (!canProgressTo(booking.status, dto.status)) {
        throw new ConflictException(
          `A ${label(booking.status)} booking cannot be marked as ${label(dto.status)}`,
        );
      }

      const from = booking.status;
      booking.status = dto.status;
      await manager.save(booking);

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'booking.status_changed',
        entityType: 'booking',
        entityId: booking.id,
        metadata: { reference: booking.bookingReference, from, to: dto.status },
        ipAddress: ip,
      });
    });
    return this.get(clinicId, id, scopeDoctorId);
  }

  /**
   * Doctor Portal: the signed-in doctor's own bookings only. Another doctor's booking id returns
   * 404, the same as an unknown id, so ids cannot be probed.
   */
  async listForDoctor(user: AuthUser, query: ListBookingsQueryDto) {
    const doctor = await findLinkedDoctor(this.dataSource.manager, user);
    return this.list(user.clinicId!, query, doctor.id);
  }

  async getForDoctor(user: AuthUser, id: string) {
    const doctor = await findLinkedDoctor(this.dataSource.manager, user);
    return this.get(user.clinicId!, id, doctor.id);
  }

  /** Doctors can progress their own visits (arrived, in session, completed, no-show). They cannot cancel or move a booking. */
  async progressForDoctor(user: AuthUser, id: string, dto: UpdateBookingStatusDto, ip: string | null) {
    const doctor = await findLinkedDoctor(this.dataSource.manager, user);
    return this.updateStatus(user.clinicId!, id, dto, user, ip, doctor.id);
  }

  /**
   * Creates a walk-in or admin booking directly on behalf of a patient.
   * Uses the same doctor row lock and slot-availability check as public booking so double-booking
   * is impossible.
   */
  async create(clinicId: string, dto: CreateAdminBookingDto, actor: AuthUser, ip: string | null) {
    if (!isIsoDate(dto.date)) {
      throw new BadRequestException('date must be a real calendar date (YYYY-MM-DD)');
    }

    const newId = await this.dataSource.transaction(async (manager) => {
      const clinic = await this.findClinic(clinicId, manager);
      const now = new Date();
      const today = clinicClock(clinic.timezone, now).date;
      if (isPastDate(dto.date, today)) {
        throw new BadRequestException('Bookings cannot be created on a past date');
      }

      const doctor = await manager
        .getRepository(Doctor)
        .createQueryBuilder('d')
        .setLock('pessimistic_write')
        .where('d.id = :doctorId', { doctorId: dto.doctorId })
        .andWhere('d.clinicId = :clinicId', { clinicId })
        .getOne();
      if (!doctor) throw new NotFoundException('Doctor not found');
      if (!doctor.isActive) throw new ConflictException('This doctor is not accepting bookings');

      const startMinute = parseClock(dto.startTime);
      const day = await this.slotsService.getAvailability(manager, {
        clinic,
        doctor,
        date: dto.date,
        now,
        lockBookings: true,
      });
      const slot = day.slots.find((s) => s.startMinute === startMinute);
      if (!slot) throw new ConflictException(SLOT_TAKEN);

      const phone = dto.patientPhone.trim();
      const fullName = dto.patientName.trim();
      const email = dto.patientEmail?.trim().toLowerCase() || null;

      let patient = await manager.findOne(Patient, { where: { clinicId, phone } });
      if (!patient) {
        patient = await manager.save(
          manager.create(Patient, { clinicId, fullName, phone, email, notes: null }),
        );
      } else {
        let dirty = false;
        if (fullName && patient.fullName !== fullName) {
          patient.fullName = fullName;
          dirty = true;
        }
        if (email && !patient.email) {
          patient.email = email;
          dirty = true;
        }
        if (dirty) await manager.save(patient);
      }

      const booking = manager.create(Booking, {
        clinicId,
        doctorId: doctor.id,
        patientId: patient.id,
        bookingReference: generateBookingReference(now.getUTCFullYear()),
        bookingDate: dto.date,
        startTime: toDbClock(slot.startMinute),
        endTime: toDbClock(slot.endMinute),
        status: BookingStatus.CONFIRMED,
        source: dto.source ?? BookingSource.ADMIN,
        visitNotes: dto.visitNotes?.trim() || null,
        cancellationReason: null,
        cancelledAt: null,
        rescheduledFromId: null,
        idempotencyKey: null,
        createdByUserId: actor.id,
      });

      try {
        await manager.save(booking);
      } catch (err) {
        if (isDuplicateKeyError(err, ACTIVE_SLOT_INDEX)) throw new ConflictException(SLOT_TAKEN);
        throw err;
      }

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'booking.created',
        entityType: 'booking',
        entityId: booking.id,
        metadata: {
          reference: booking.bookingReference,
          doctorId: doctor.id,
          date: booking.bookingDate,
          startTime: booking.startTime,
          source: booking.source,
        },
        ipAddress: ip,
      });

      return booking.id;
    });

    return this.get(clinicId, newId);
  }

  /** Cancels a confirmed booking. Its slot is released at once, because cancelled rows leave the slot index. */
  async cancel(clinicId: string, id: string, dto: CancelBookingDto, actor: AuthUser, ip: string | null) {
    await this.dataSource.transaction(async (manager) => {
      const clinic = await this.findClinic(clinicId, manager);
      const booking = await this.lockBooking(manager, clinicId, id);
      this.assertChangeable(booking, clinic.timezone);

      const reason = dto.reason?.trim() || null;
      booking.status = BookingStatus.CANCELLED;
      booking.cancelledAt = new Date();
      booking.cancellationReason = reason;
      await manager.save(booking);

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'booking.cancelled',
        entityType: 'booking',
        entityId: booking.id,
        metadata: {
          reference: booking.bookingReference,
          date: booking.bookingDate,
          startTime: booking.startTime,
          reason,
        },
        ipAddress: ip,
      });
    });
    const view = await this.get(clinicId, id);
    const clinic = await this.findClinic(clinicId);
    if (view.patient?.email) {
      await this.notificationsService.sendBookingCancellation({
        clinicId,
        clinicName: clinic.name,
        bookingId: view.id,
        bookingReference: view.reference,
        bookingDate: view.bookingDate,
        startTime: view.startTime,
        endTime: view.endTime,
        timezone: clinic.timezone,
        doctorName: view.doctor?.fullName ?? 'Doctor',
        patientName: view.patient.fullName,
        patientEmail: view.patient.email,
        reason: view.cancellationReason,
      });
    }
    return view;
  }

  /**
   * Moves a confirmed booking to another open slot with the same doctor.
   *
   * One transaction: the old booking is cancelled and a new one is created. If the new slot is
   * taken, the throw rolls everything back, so the patient keeps the original slot.
   */
  async reschedule(clinicId: string, id: string, dto: RescheduleBookingDto, actor: AuthUser, ip: string | null) {
    const newId = await this.dataSource.transaction(async (manager) => {
      const clinic = await this.findClinic(clinicId, manager);
      const today = clinicClock(clinic.timezone, new Date()).date;
      if (isPastDate(dto.date, today)) {
        throw new BadRequestException('Bookings cannot be moved to a past date');
      }

      // Lock the doctor first, the same order as public booking, so the two never deadlock.
      const probe = await manager.findOne(Booking, {
        where: { id, clinicId },
        select: { id: true, doctorId: true },
      });
      if (!probe) throw new NotFoundException('Booking not found');

      const doctor = await manager
        .getRepository(Doctor)
        .createQueryBuilder('d')
        .setLock('pessimistic_write')
        .where('d.id = :doctorId', { doctorId: probe.doctorId })
        .andWhere('d.clinicId = :clinicId', { clinicId })
        .getOne();
      if (!doctor) throw new NotFoundException('Doctor not found');
      if (!doctor.isActive) throw new ConflictException('This doctor is not accepting bookings');

      const current = await this.lockBooking(manager, clinicId, id);
      this.assertChangeable(current, clinic.timezone);

      const startMinute = parseClock(dto.startTime);
      if (dto.date === current.bookingDate && toDbClock(startMinute) === current.startTime) {
        throw new BadRequestException('The booking is already at this date and time');
      }

      // Free the old slot first, so the availability check below sees it as open. The throw below
      // rolls this change back if the new slot is taken.
      current.status = BookingStatus.CANCELLED;
      current.cancelledAt = new Date();
      current.cancellationReason = 'Rescheduled';
      await manager.save(current);

      const day = await this.slotsService.getAvailability(manager, {
        clinic,
        doctor,
        date: dto.date,
        now: new Date(),
        lockBookings: true,
      });
      const slot = day.slots.find((s) => s.startMinute === startMinute);
      if (!slot) throw new ConflictException(SLOT_TAKEN);

      const replacement = manager.create(Booking, {
        clinicId,
        doctorId: doctor.id,
        patientId: current.patientId,
        bookingReference: generateBookingReference(new Date().getUTCFullYear()),
        bookingDate: dto.date,
        startTime: toDbClock(slot.startMinute),
        endTime: toDbClock(slot.endMinute),
        status: BookingStatus.CONFIRMED,
        source: current.source,
        visitNotes: current.visitNotes,
        cancellationReason: null,
        cancelledAt: null,
        rescheduledFromId: current.id,
        // Never copy the idempotency key: it is unique, and it belongs to the original request.
        idempotencyKey: null,
        createdByUserId: current.createdByUserId,
      });

      try {
        await manager.save(replacement);
      } catch (err) {
        if (isDuplicateKeyError(err, ACTIVE_SLOT_INDEX)) throw new ConflictException(SLOT_TAKEN);
        throw err;
      }

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'booking.rescheduled',
        entityType: 'booking',
        entityId: replacement.id,
        metadata: {
          fromBookingId: current.id,
          fromReference: current.bookingReference,
          fromDate: current.bookingDate,
          fromStartTime: current.startTime,
          reference: replacement.bookingReference,
          date: replacement.bookingDate,
          startTime: replacement.startTime,
        },
        ipAddress: ip,
      });

      return replacement.id;
    });

    const view = await this.get(clinicId, newId);
    const clinic = await this.findClinic(clinicId);
    if (view.patient?.email) {
      await this.notificationsService.sendBookingReschedule({
        clinicId,
        clinicName: clinic.name,
        bookingId: view.id,
        bookingReference: view.reference,
        bookingDate: view.bookingDate,
        startTime: view.startTime,
        endTime: view.endTime,
        timezone: clinic.timezone,
        doctorName: view.doctor?.fullName ?? 'Doctor',
        patientName: view.patient.fullName,
        patientEmail: view.patient.email,
      });
    }
    return view;
  }

  private assertChangeable(booking: Booking, timezone: string) {
    const today = clinicClock(timezone, new Date()).date;
    if (isPastDate(booking.bookingDate, today)) {
      throw new ConflictException('Past bookings cannot be changed');
    }
    if (!isOpenForChange(booking.status)) {
      throw new ConflictException(
        `Only confirmed bookings can be cancelled or rescheduled. This booking is ${label(booking.status)}.`,
      );
    }
  }

  /** Loads the booking with a row lock. Scoped to the clinic, so another clinic's id returns 404. */
  private async lockBooking(
    manager: EntityManager,
    clinicId: string,
    id: string,
    scopeDoctorId?: string,
  ): Promise<Booking> {
    const booking = await manager.findOne(Booking, {
      where: { id, clinicId, ...(scopeDoctorId ? { doctorId: scopeDoctorId } : {}) },
      lock: { mode: 'pessimistic_write' },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  private async findClinic(clinicId: string, manager: EntityManager = this.dataSource.manager): Promise<Clinic> {
    return manager.findOneByOrFail(Clinic, { id: clinicId });
  }
}

function label(status: BookingStatus): string {
  return status.replace(/_/g, ' ');
}

export function toBookingView(b: Booking) {
  return {
    id: b.id,
    reference: b.bookingReference,
    status: b.status,
    source: b.source,
    bookingDate: b.bookingDate,
    startTime: b.startTime.slice(0, 5),
    endTime: b.endTime.slice(0, 5),
    doctor: b.doctor ? { id: b.doctor.id, fullName: b.doctor.fullName, specialty: b.doctor.specialty } : null,
    patient: b.patient
      ? { id: b.patient.id, fullName: b.patient.fullName, phone: b.patient.phone, email: b.patient.email }
      : null,
    visitNotes: b.visitNotes,
    cancellationReason: b.cancellationReason,
    cancelledAt: b.cancelledAt,
    rescheduledFromId: b.rescheduledFromId,
    createdAt: b.createdAt,
  };
}
