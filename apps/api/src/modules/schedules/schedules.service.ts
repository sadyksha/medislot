import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Between, DataSource, EntityManager, In, MoreThanOrEqual } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { recordAudit } from '../../common/audit/record-audit';
import { Booking, Clinic, Doctor, DoctorSchedule, DoctorScheduleOverride } from '../../database/entities';
import { BookingStatus, ScheduleOverrideType } from '../../database/enums';
import { clinicClock, isIsoDate, parseClock, toDbClock, weekdayOf } from '../slots/clock';
import {
  BookingWindow,
  findOverrideConflicts,
  findScheduleConflicts,
  StoredOverride,
  validateOverride,
  validateWeeklyIntervals,
} from './schedule-rules';
import {
  CreateDateOverrideDto,
  ListDateOverridesQueryDto,
  ReplaceWeeklyScheduleDto,
} from './dto/schedule.dto';

/** Bookings that still occupy the doctor's time. Completed, no-show, and cancelled bookings are history. */
const UPCOMING_STATUSES = [BookingStatus.CONFIRMED, BookingStatus.ARRIVED, BookingStatus.IN_SESSION];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_RANGE_DAYS = 90;
const MAX_RANGE_DAYS = 366;

@Injectable()
export class SchedulesService {
  constructor(private readonly dataSource: DataSource) {}

  async getWeekly(clinicId: string, doctorId: string) {
    const manager = this.dataSource.manager;
    await this.findDoctor(manager, clinicId, doctorId);
    const clinic = await this.findClinic(manager, clinicId);

    const rows = await manager.find(DoctorSchedule, {
      where: { clinicId, doctorId, isActive: true },
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
    });

    return {
      doctorId,
      clinicWorkingDays: clinic.workingDays,
      intervals: rows.map(toIntervalView),
      conflictingBookings: [],
    };
  }

  /**
   * Replaces the whole weekly schedule. Existing bookings that fall outside the new hours are
   * returned in a 409 unless `confirmConflicts` is set. They are never cancelled.
   */
  async replaceWeekly(
    clinicId: string,
    doctorId: string,
    dto: ReplaceWeeklyScheduleDto,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      await this.findDoctor(manager, clinicId, doctorId, true);
      const clinic = await this.findClinic(manager, clinicId);
      const today = clinicClock(clinic.timezone, new Date()).date;

      const errors = validateWeeklyIntervals(dto.intervals);
      for (const interval of dto.intervals) {
        if (!clinic.workingDays.includes(interval.dayOfWeek)) {
          errors.push(`${DAY_NAMES[interval.dayOfWeek]}: the clinic is closed on this day`);
        }
      }
      if (errors.length > 0) {
        throw new BadRequestException([...new Set(errors)]);
      }

      const intervals = dto.intervals.map((i) => ({
        dayOfWeek: i.dayOfWeek,
        startTime: toDbClock(parseClock(i.startTime)),
        endTime: toDbClock(parseClock(i.endTime)),
        slotDurationMinutes: i.slotDurationMinutes ?? null,
      }));

      const bookings = await this.loadBookings(manager, clinicId, doctorId, today);
      const overrides = await manager.find(DoctorScheduleOverride, {
        where: { clinicId, doctorId, overrideDate: MoreThanOrEqual(today) },
      });

      const conflictWindows = findScheduleConflicts({
        intervals: intervals.map((i) => ({
          dayOfWeek: i.dayOfWeek,
          startMinute: parseClock(i.startTime),
          endMinute: parseClock(i.endTime),
        })),
        overrides: overrides.map((o) => ({ ...toStoredOverride(o), date: o.overrideDate })),
        clinicWorkingDays: clinic.workingDays,
        bookings: bookings.map(toBookingWindow),
      });
      const conflicts = pickBookings(bookings, conflictWindows);

      if (conflicts.length > 0 && !dto.confirmConflicts) {
        throw new ConflictException({
          message: `${conflicts.length} upcoming booking(s) fall outside the new hours. Review them, then confirm to save. Bookings are not cancelled automatically.`,
          conflictingBookings: conflicts.map(toBookingSummary),
        });
      }

      await manager.delete(DoctorSchedule, { clinicId, doctorId });
      const saved = await manager.save(
        intervals.map((i) =>
          manager.create(DoctorSchedule, {
            clinicId,
            doctorId,
            dayOfWeek: i.dayOfWeek,
            startTime: i.startTime,
            endTime: i.endTime,
            slotDurationMinutes: i.slotDurationMinutes,
            isActive: true,
          }),
        ),
      );

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor_schedule.updated',
        entityType: 'doctor',
        entityId: doctorId,
        metadata: {
          intervalCount: saved.length,
          conflictingBookingIds: conflicts.map((b) => b.id),
          conflictsConfirmed: conflicts.length > 0,
        },
        ipAddress,
      });

      return {
        doctorId,
        clinicWorkingDays: clinic.workingDays,
        intervals: sortIntervals(saved).map(toIntervalView),
        conflictingBookings: conflicts.map(toBookingSummary),
      };
    });
  }

  async listOverrides(clinicId: string, doctorId: string, query: ListDateOverridesQueryDto) {
    const manager = this.dataSource.manager;
    await this.findDoctor(manager, clinicId, doctorId);
    const clinic = await this.findClinic(manager, clinicId);
    const today = clinicClock(clinic.timezone, new Date()).date;

    const from = query.from ?? today;
    const to = query.to ?? addDays(from, DEFAULT_RANGE_DAYS);
    if (!isIsoDate(from) || !isIsoDate(to)) {
      throw new BadRequestException('from and to must be real calendar dates (YYYY-MM-DD)');
    }
    if (to < from) {
      throw new BadRequestException('to must be on or after from');
    }
    if (daysBetween(from, to) > MAX_RANGE_DAYS) {
      throw new BadRequestException(`The date range can be at most ${MAX_RANGE_DAYS} days`);
    }

    const rows = await manager.find(DoctorScheduleOverride, {
      where: { clinicId, doctorId, overrideDate: Between(from, to) },
      order: { overrideDate: 'ASC', startTime: 'ASC' },
    });
    return rows.map(toOverrideView);
  }

  /**
   * Adds a day off, custom hours, or a blocked slot for one date. Overlapping bookings are
   * returned in a 409 unless `confirmConflicts` is set. They are never cancelled.
   */
  async createOverride(
    clinicId: string,
    doctorId: string,
    dto: CreateDateOverrideDto,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      await this.findDoctor(manager, clinicId, doctorId, true);
      const clinic = await this.findClinic(manager, clinicId);
      const today = clinicClock(clinic.timezone, new Date()).date;

      if (!isIsoDate(dto.overrideDate)) {
        throw new BadRequestException('overrideDate must be a real calendar date');
      }
      if (dto.overrideDate < today) {
        throw new BadRequestException('Overrides cannot be set for a past date');
      }

      const shapeErrors = validateOverride({
        type: dto.type,
        startTime: dto.startTime,
        endTime: dto.endTime,
      });
      if (shapeErrors.length > 0) {
        throw new BadRequestException(shapeErrors);
      }

      const weekday = weekdayOf(dto.overrideDate);
      const clinicOpen = clinic.workingDays.includes(weekday);
      if (dto.type === ScheduleOverrideType.CUSTOM_HOURS && !clinicOpen) {
        throw new BadRequestException(
          `The clinic is closed on ${DAY_NAMES[weekday]}s, so custom hours cannot be added for this date`,
        );
      }

      const startMinute = dto.startTime ? parseClock(dto.startTime) : null;
      const endMinute = dto.endTime ? parseClock(dto.endTime) : null;
      const candidate: StoredOverride = {
        type: dto.type as StoredOverride['type'],
        startMinute,
        endMinute,
      };

      const weeklyRows = await manager.find(DoctorSchedule, {
        where: { clinicId, doctorId, dayOfWeek: weekday, isActive: true },
      });
      const existing = await manager.find(DoctorScheduleOverride, {
        where: { clinicId, doctorId, overrideDate: dto.overrideDate },
      });
      const bookings = await this.loadBookings(manager, clinicId, doctorId, dto.overrideDate, dto.overrideDate);

      const conflictWindows = findOverrideConflicts({
        override: candidate,
        existing: existing.map(toStoredOverride),
        weekly: weeklyRows.map((r) => ({
          startMinute: parseClock(r.startTime),
          endMinute: parseClock(r.endTime),
        })),
        clinicOpen,
        bookings: bookings.map(toBookingWindow),
      });
      const conflicts = pickBookings(bookings, conflictWindows);

      if (conflicts.length > 0 && !dto.confirmConflicts) {
        throw new ConflictException({
          message: `${conflicts.length} upcoming booking(s) overlap this change. Review them, then confirm to save. Bookings are not cancelled automatically.`,
          conflictingBookings: conflicts.map(toBookingSummary),
        });
      }

      const saved = await manager.save(
        manager.create(DoctorScheduleOverride, {
          clinicId,
          doctorId,
          overrideDate: dto.overrideDate,
          type: dto.type,
          startTime: startMinute !== null ? toDbClock(startMinute) : null,
          endTime: endMinute !== null ? toDbClock(endMinute) : null,
          reason: dto.reason?.trim() || null,
          createdByUserId: actor.id,
        }),
      );

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor_schedule_override.created',
        entityType: 'doctor_schedule_override',
        entityId: saved.id,
        metadata: {
          doctorId,
          overrideDate: saved.overrideDate,
          type: saved.type,
          startTime: saved.startTime,
          endTime: saved.endTime,
          conflictingBookingIds: conflicts.map((b) => b.id),
          conflictsConfirmed: conflicts.length > 0,
        },
        ipAddress,
      });

      return {
        override: toOverrideView(saved),
        conflictingBookings: conflicts.map(toBookingSummary),
      };
    });
  }

  /**
   * Removes a date override. Availability is recalculated on the next request because slots are
   * computed from live rules. Past overrides are kept as history.
   */
  async deleteOverride(
    clinicId: string,
    doctorId: string,
    overrideId: string,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      await this.findDoctor(manager, clinicId, doctorId, true);
      const clinic = await this.findClinic(manager, clinicId);
      const today = clinicClock(clinic.timezone, new Date()).date;

      const override = await manager.findOne(DoctorScheduleOverride, {
        where: { id: overrideId, clinicId, doctorId },
      });
      if (!override) {
        throw new NotFoundException('Override not found');
      }
      if (override.overrideDate < today) {
        throw new BadRequestException('Past overrides are kept as history and cannot be removed');
      }

      await manager.delete(DoctorScheduleOverride, { id: overrideId });

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'doctor_schedule_override.deleted',
        entityType: 'doctor_schedule_override',
        entityId: overrideId,
        metadata: {
          doctorId,
          overrideDate: override.overrideDate,
          type: override.type,
          startTime: override.startTime,
          endTime: override.endTime,
        },
        ipAddress,
      });

      return { deleted: true, id: overrideId, availabilityRecalculated: true };
    });
  }

  private async findDoctor(
    manager: EntityManager,
    clinicId: string,
    doctorId: string,
    lock = false,
  ): Promise<Doctor> {
    // Booking transactions lock the doctor row first. Locking it here serializes schedule edits
    // with bookings, so a conflict check always sees the bookings that will exist after the save.
    const doctor = await manager.findOne(Doctor, {
      where: { id: doctorId, clinicId },
      lock: lock ? { mode: 'pessimistic_write' } : undefined,
    });
    if (!doctor) {
      throw new NotFoundException('Doctor not found');
    }
    return doctor;
  }

  private async findClinic(manager: EntityManager, clinicId: string): Promise<Clinic> {
    const clinic = await manager.findOne(Clinic, { where: { id: clinicId } });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }
    return clinic;
  }

  /** Upcoming, non-cancelled bookings for one doctor from `fromDate` (or within a single range). */
  private loadBookings(
    manager: EntityManager,
    clinicId: string,
    doctorId: string,
    fromDate: string,
    toDate?: string,
  ): Promise<Booking[]> {
    return manager.find(Booking, {
      where: {
        clinicId,
        doctorId,
        status: In(UPCOMING_STATUSES),
        bookingDate: toDate ? Between(fromDate, toDate) : MoreThanOrEqual(fromDate),
      },
      relations: { patient: true },
      order: { bookingDate: 'ASC', startTime: 'ASC' },
    });
  }
}

/** Returns the booking entities whose ids appear in `windows`, keeping the original order. */
function pickBookings(bookings: Booking[], windows: BookingWindow[]): Booking[] {
  const ids = new Set(windows.map((w) => w.id));
  return bookings.filter((b) => ids.has(b.id));
}

function toBookingWindow(b: Booking): BookingWindow {
  return {
    id: b.id,
    date: b.bookingDate,
    startMinute: parseClock(b.startTime),
    endMinute: parseClock(b.endTime),
  };
}

function toStoredOverride(o: DoctorScheduleOverride): StoredOverride {
  return {
    type: o.type as StoredOverride['type'],
    startMinute: o.startTime ? parseClock(o.startTime) : null,
    endMinute: o.endTime ? parseClock(o.endTime) : null,
  };
}

function toBookingSummary(b: Booking) {
  return {
    id: b.id,
    bookingReference: b.bookingReference,
    bookingDate: b.bookingDate,
    startTime: b.startTime.slice(0, 5),
    endTime: b.endTime.slice(0, 5),
    status: b.status,
    patientName: b.patient?.fullName ?? null,
    patientPhone: b.patient?.phone ?? null,
  };
}

function toIntervalView(s: DoctorSchedule) {
  return {
    id: s.id,
    dayOfWeek: s.dayOfWeek,
    startTime: s.startTime.slice(0, 5),
    endTime: s.endTime.slice(0, 5),
    slotDurationMinutes: s.slotDurationMinutes,
  };
}

function toOverrideView(o: DoctorScheduleOverride) {
  return {
    id: o.id,
    doctorId: o.doctorId,
    overrideDate: o.overrideDate,
    type: o.type,
    startTime: o.startTime ? o.startTime.slice(0, 5) : null,
    endTime: o.endTime ? o.endTime.slice(0, 5) : null,
    reason: o.reason,
    createdAt: o.createdAt,
  };
}

function sortIntervals(rows: DoctorSchedule[]): DoctorSchedule[] {
  return [...rows].sort(
    (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime),
  );
}

/** Adds days to a YYYY-MM-DD date. Pure calendar arithmetic, timezone independent. */
function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}
