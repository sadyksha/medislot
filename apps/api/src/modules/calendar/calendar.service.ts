import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Between, DataSource, Not } from 'typeorm';
import { Booking, Clinic, Doctor } from '../../database/entities';
import { BookingStatus } from '../../database/enums';
import { clinicClock, formatClock, isIsoDate, parseClock } from '../slots/clock';
import { SlotsService } from '../slots/slots.service';

export interface CalendarBookingBlock {
  kind: 'booking';
  startTime: string;
  endTime: string;
  bookingId: string;
  reference: string;
  status: BookingStatus;
  source: string;
  patient: { fullName: string; phone: string } | null;
}

export interface CalendarFreeBlock {
  kind: 'free';
  startTime: string;
  endTime: string;
}

export type CalendarBlock = CalendarBookingBlock | CalendarFreeBlock;

/**
 * Master calendar (owner: Urja). One clinic-local day across every doctor. Each doctor's column
 * shows their active bookings and the times still open. Cancelled bookings are left out, so their
 * time appears as free again.
 */
@Injectable()
export class CalendarService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly slotsService: SlotsService,
  ) {}

  async day(clinicId: string, date: string | undefined, now = new Date()) {
    const manager = this.dataSource.manager;
    const clinic = await manager.findOne(Clinic, { where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clinic not found');

    const today = clinicClock(clinic.timezone, now).date;
    const day = date ?? today;
    if (!isIsoDate(day)) throw new BadRequestException('date must be a real calendar date (YYYY-MM-DD)');

    // Inactive doctors are included when they still have bookings that day, so no booking disappears.
    const doctors = await manager.find(Doctor, { where: { clinicId }, order: { fullName: 'ASC' } });
    const bookings = await manager.find(Booking, {
      where: { clinicId, bookingDate: day, status: Not(BookingStatus.CANCELLED) },
      relations: { patient: true },
      order: { startTime: 'ASC' },
    });

    const availability = await Promise.all(
      doctors.map((doctor) =>
        this.slotsService.getAvailability(manager, { clinic, doctor, date: day, now }),
      ),
    );

    const counts: Record<BookingStatus, number> = {
      [BookingStatus.CONFIRMED]: 0,
      [BookingStatus.ARRIVED]: 0,
      [BookingStatus.IN_SESSION]: 0,
      [BookingStatus.COMPLETED]: 0,
      [BookingStatus.NO_SHOW]: 0,
      [BookingStatus.CANCELLED]: 0,
    };
    for (const b of bookings) counts[b.status] += 1;

    const columns = doctors.map((doctor, i) => {
      const own = bookings.filter((b) => b.doctorId === doctor.id);
      const bookingBlocks: CalendarBookingBlock[] = own.map((b) => ({
        kind: 'booking',
        startTime: b.startTime.slice(0, 5),
        endTime: b.endTime.slice(0, 5),
        bookingId: b.id,
        reference: b.bookingReference,
        status: b.status,
        source: b.source,
        patient: b.patient ? { fullName: b.patient.fullName, phone: b.patient.phone } : null,
      }));
      const freeBlocks: CalendarFreeBlock[] = availability[i].slots.map((s) => ({
        kind: 'free',
        startTime: formatClock(s.startMinute),
        endTime: formatClock(s.endMinute),
      }));
      const blocks: CalendarBlock[] = [...bookingBlocks, ...freeBlocks].sort(
        (a, b) => parseClock(a.startTime) - parseClock(b.startTime),
      );
      return {
        doctor: {
          id: doctor.id,
          fullName: doctor.fullName,
          specialty: doctor.specialty,
          isActive: doctor.isActive,
          slotDurationMinutes: doctor.slotDurationMinutes,
        },
        blocks,
        bookingCount: bookingBlocks.length,
        freeCount: freeBlocks.length,
      };
    });

    return {
      date: day,
      timezone: clinic.timezone,
      isToday: day === today,
      counts,
      doctors: columns,
    };
  }

  /** Range of clinic-local days for Month, Week, and unified Day calendar views (max 45 days). */
  async range(
    clinicId: string,
    from: string,
    to: string,
    doctorId?: string,
    now = new Date(),
  ) {
    const manager = this.dataSource.manager;
    const clinic = await manager.findOne(Clinic, { where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clinic not found');

    if (!isIsoDate(from) || !isIsoDate(to)) {
      throw new BadRequestException('from and to must be real calendar dates (YYYY-MM-DD)');
    }
    const startMs = Date.parse(`${from}T00:00:00Z`);
    const endMs = Date.parse(`${to}T00:00:00Z`);
    if (endMs < startMs) {
      throw new BadRequestException('to must be on or after from');
    }
    const spanDays = Math.round((endMs - startMs) / 86_400_000) + 1;
    if (spanDays > 45) {
      throw new BadRequestException('Calendar range cannot exceed 45 days');
    }

    const today = clinicClock(clinic.timezone, now).date;
    const doctors = await manager.find(Doctor, { where: { clinicId }, order: { fullName: 'ASC' } });
    const doctorMap = new Map(doctors.map((d) => [d.id, d]));

    const where: Record<string, unknown> = {
      clinicId,
      bookingDate: Between(from, to),
      status: Not(BookingStatus.CANCELLED),
    };
    if (doctorId) where.doctorId = doctorId;

    const bookings = await manager.find(Booking, {
      where,
      relations: { patient: true },
      order: { bookingDate: 'ASC', startTime: 'ASC' },
    });

    const counts: Record<BookingStatus, number> = {
      [BookingStatus.CONFIRMED]: 0,
      [BookingStatus.ARRIVED]: 0,
      [BookingStatus.IN_SESSION]: 0,
      [BookingStatus.COMPLETED]: 0,
      [BookingStatus.NO_SHOW]: 0,
      [BookingStatus.CANCELLED]: 0,
    };
    for (const b of bookings) counts[b.status] += 1;

    return {
      from,
      to,
      today,
      timezone: clinic.timezone,
      counts,
      doctors: doctors.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        specialty: d.specialty,
        isActive: d.isActive,
        slotDurationMinutes: d.slotDurationMinutes,
      })),
      bookings: bookings.map((b) => {
        const doc = doctorMap.get(b.doctorId);
        return {
          id: b.id,
          date: b.bookingDate,
          startTime: b.startTime.slice(0, 5),
          endTime: b.endTime.slice(0, 5),
          reference: b.bookingReference,
          status: b.status,
          source: b.source,
          doctorId: b.doctorId,
          doctorName: doc?.fullName ?? 'Unknown doctor',
          specialty: doc?.specialty ?? '',
          patient: b.patient ? { fullName: b.patient.fullName, phone: b.patient.phone } : null,
        };
      }),
    };
  }
}
