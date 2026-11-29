import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomInt } from 'crypto';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import {
  AuditLog,
  Booking,
  Clinic,
  Doctor,
  Patient,
} from '../../database/entities';
import {
  BookingSource,
  BookingStatus,
  ClinicStatus,
} from '../../database/enums';
import { clinicClock, formatClock, isIsoDate, parseClock, toDbClock } from '../slots/clock';
import { NotificationsService } from '../notifications/notifications.service';
import { SlotsService } from '../slots/slots.service';
import { CreatePublicBookingDto, DoctorsQueryDto, SlotsQueryDto } from './dto/public-booking.dto';

/** Name of the generated-column unique index that enforces one active booking per slot. */
export const ACTIVE_SLOT_INDEX = 'UQ_bookings_active_slot';
const REFERENCE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

@Injectable()
export class PublicBookingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly slotsService: SlotsService,
    private readonly notificationsService: NotificationsService,
    @InjectRepository(Clinic)
    private readonly clinicRepo: Repository<Clinic>,
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
  ) {}

  async getClinicInfo(slug: string) {
    const clinic = await this.getPublicClinic(slug);
    return {
      name: clinic.name,
      slug: clinic.slug,
      address: clinic.address,
      phone: clinic.phone,
      timezone: clinic.timezone,
      currency: clinic.currency,
      workingDays: clinic.workingDays,
      theme: {
        primaryColor: clinic.themePrimaryColor,
        accentColor: clinic.themeAccentColor,
      },
    };
  }

  async listDoctors(slug: string, query: DoctorsQueryDto) {
    const clinic = await this.getPublicClinic(slug);

    const qb = this.doctorRepo
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.department', 'department')
      .where('d.clinicId = :clinicId', { clinicId: clinic.id })
      .andWhere('d.isActive = :active', { active: true })
      .orderBy('d.fullName', 'ASC');

    const q = query.q?.trim();
    if (q) {
      qb.andWhere('(d.fullName LIKE :q OR d.specialty LIKE :q)', { q: `%${escapeLike(q)}%` });
    }

    const doctors = await qb.getMany();

    return doctors.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      slug: d.slug,
      specialty: d.specialty,
      consultationFee: Number(d.consultationFee),
      education: d.education,
      experienceYears: d.experienceYears,
      bio: d.bio,
      slotDurationMinutes: d.slotDurationMinutes,
      department: d.department ? { id: d.department.id, name: d.department.name } : null,
    }));
  }

  async getSlots(slug: string, query: SlotsQueryDto) {
    const clinic = await this.getPublicClinic(slug);
    this.assertValidDate(query.date);

    const doctor = await this.findBookableDoctor(clinic.id, query.doctorId);
    const day = await this.slotsService.getAvailability(this.dataSource.manager, {
      clinic,
      doctor,
      date: query.date,
      now: new Date(),
    });

    return {
      date: day.date,
      timezone: day.timezone,
      slotDurationMinutes: day.slotDurationMinutes,
      slots: day.slots.map((s) => ({
        startTime: formatClock(s.startMinute),
        endTime: formatClock(s.endMinute),
      })),
    };
  }

  /**
   * Books one slot for a patient.
   *
   * Concurrency: the doctor row is locked with SELECT ... FOR UPDATE first, so bookings for the
   * same doctor run one at a time. Availability is checked again under that lock, and the
   * generated-column unique index is the last line of defence if anything slips through.
   *
   * Idempotency: the idempotency key is scoped to the clinic and stored as a SHA-256 hash.
   * A retry with the same key returns the original booking (replayed = true).
   */
  async createBooking(slug: string, dto: CreatePublicBookingDto, ipAddress: string | null) {
    const clinic = await this.getPublicClinic(slug);
    this.assertValidDate(dto.date);
    if (dto.date < clinicClock(clinic.timezone, new Date()).date) {
      throw new BadRequestException('Bookings cannot be made for a past date');
    }

    const keyHash = hashIdempotencyKey(clinic.id, dto.idempotencyKey);
    const startMinute = parseClock(dto.startTime);
    const phone = normalizePhone(dto.patient.phone);
    const reference = generateBookingReference(new Date().getUTCFullYear());

    const result = await this.dataSource.transaction(async (manager) => {
      const doctor = await manager
        .getRepository(Doctor)
        .createQueryBuilder('d')
        .setLock('pessimistic_write')
        .where('d.id = :id', { id: dto.doctorId })
        .andWhere('d.clinicId = :clinicId', { clinicId: clinic.id })
        .andWhere('d.isActive = :active', { active: true })
        .getOne();

      if (!doctor) {
        throw new NotFoundException('Doctor not found or not accepting bookings');
      }

      const existing = await manager.findOne(Booking, {
        where: { idempotencyKey: keyHash },
        relations: { patient: true },
      });
      if (existing) {
        const sameRequest =
          existing.doctorId === doctor.id &&
          existing.bookingDate === dto.date &&
          existing.startTime === toDbClock(startMinute);
        if (!sameRequest) {
          throw new ConflictException(
            'This idempotency key was already used for a different booking',
          );
        }
        return { booking: existing, patient: existing.patient, doctor, replayed: true };
      }

      const day = await this.slotsService.getAvailability(manager, {
        clinic,
        doctor,
        date: dto.date,
        now: new Date(),
        lockBookings: true,
      });
      const slot = day.slots.find((s) => s.startMinute === startMinute);
      if (!slot) {
        throw new ConflictException(
          'This time slot is no longer available. Please choose another time.',
        );
      }

      let patient = await manager.findOne(Patient, { where: { clinicId: clinic.id, phone } });
      if (!patient) {
        patient = manager.create(Patient, {
          clinicId: clinic.id,
          fullName: dto.patient.fullName.trim(),
          phone,
          email: dto.patient.email.trim().toLowerCase(),
          notes: null,
        });
        await manager.save(patient);
      } else if (!patient.email && dto.patient.email) {
        // Only fill blanks. Existing patient details are never overwritten by a public request.
        patient.email = dto.patient.email.trim().toLowerCase();
        await manager.save(patient);
      }

      const booking = manager.create(Booking, {
        clinicId: clinic.id,
        doctorId: doctor.id,
        patientId: patient.id,
        bookingReference: reference,
        bookingDate: dto.date,
        startTime: toDbClock(slot.startMinute),
        endTime: toDbClock(slot.endMinute),
        status: BookingStatus.CONFIRMED,
        source: BookingSource.PUBLIC,
        visitNotes: dto.visitNotes?.trim() || null,
        cancellationReason: null,
        cancelledAt: null,
        rescheduledFromId: null,
        idempotencyKey: keyHash,
        createdByUserId: null,
      });

      try {
        await manager.save(booking);
      } catch (err) {
        if (isDuplicateKeyError(err, ACTIVE_SLOT_INDEX)) {
          throw new ConflictException(
            'This time slot is no longer available. Please choose another time.',
          );
        }
        throw err;
      }

      await manager.save(
        manager.create(AuditLog, {
          clinicId: clinic.id,
          actorUserId: null,
          actorRole: 'patient',
          action: 'booking.created',
          entityType: 'booking',
          entityId: booking.id,
          metadata: {
            source: BookingSource.PUBLIC,
            reference,
            doctorId: doctor.id,
            date: dto.date,
            startTime: toDbClock(slot.startMinute),
          },
          ipAddress,
        }),
      );

      return { booking, patient, doctor, replayed: false };
    });

    if (!result.replayed && result.patient?.email) {
      await this.notificationsService.sendBookingConfirmation({
        clinicId: clinic.id,
        clinicName: clinic.name,
        bookingId: result.booking.id,
        bookingReference: result.booking.bookingReference,
        bookingDate: result.booking.bookingDate,
        startTime: formatClock(parseClock(result.booking.startTime)),
        endTime: formatClock(parseClock(result.booking.endTime)),
        timezone: clinic.timezone,
        doctorName: result.doctor.fullName,
        patientName: result.patient.fullName,
        patientEmail: result.patient.email,
      });
    }

    return {
      reference: result.booking.bookingReference,
      status: result.booking.status,
      date: result.booking.bookingDate,
      startTime: formatClock(parseClock(result.booking.startTime)),
      endTime: formatClock(parseClock(result.booking.endTime)),
      timezone: clinic.timezone,
      visitNotes: result.booking.visitNotes,
      clinic: { name: clinic.name, slug: clinic.slug },
      doctor: {
        id: result.doctor.id,
        fullName: result.doctor.fullName,
        specialty: result.doctor.specialty,
      },
      patient: result.patient
        ? { fullName: result.patient.fullName, phone: result.patient.phone }
        : null,
      createdAt: result.booking.createdAt,
      replayed: result.replayed,
    };
  }

  private async getPublicClinic(slug: string): Promise<Clinic> {
    const clinic = await this.clinicRepo.findOne({
      where: { slug: slug.trim().toLowerCase() },
    });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }
    if (clinic.status === ClinicStatus.BLOCKED) {
      throw new ForbiddenException('This clinic is not accepting online bookings');
    }
    return clinic;
  }

  private async findBookableDoctor(clinicId: string, doctorId: string): Promise<Doctor> {
    const doctor = await this.doctorRepo.findOne({
      where: { id: doctorId, clinicId, isActive: true },
    });
    if (!doctor) {
      throw new NotFoundException('Doctor not found');
    }
    return doctor;
  }

  private assertValidDate(date: string) {
    if (!isIsoDate(date)) {
      throw new BadRequestException('date is not a valid calendar date');
    }
  }
}

export function hashIdempotencyKey(clinicId: string, key: string): string {
  return createHash('sha256').update(`${clinicId}:${key}`).digest('hex');
}

export function normalizePhone(raw: string): string {
  return raw.replace(/[\s\-().]/g, '');
}

export function generateBookingReference(year: number): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  }
  return `MS-${year}-${code}`;
}

export function isDuplicateKeyError(err: unknown, keyName: string): boolean {
  if (!(err instanceof QueryFailedError)) return false;
  const driverError = err.driverError as { code?: string; message?: string } | undefined;
  return driverError?.code === 'ER_DUP_ENTRY' && (driverError.message ?? '').includes(keyName);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
