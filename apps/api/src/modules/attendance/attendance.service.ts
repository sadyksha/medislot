import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Between, DataSource, In } from 'typeorm';
import { recordAudit } from '../../common/audit/record-audit';
import type { AuthUser } from '../../common/auth';
import {
  Clinic,
  Doctor,
  DoctorAttendance,
  DoctorSchedule,
  DoctorScheduleOverride,
} from '../../database/entities';
import { AttendanceStatus, ScheduleOverrideType } from '../../database/enums';
import { findLinkedDoctor } from '../doctors/linked-doctor';
import { clinicClock, parseClock, weekdayOf } from '../slots/clock';
import {
  attendanceRangeProblem,
  classifyCheckIn,
  derivedStatus,
  enumerateDates,
  haversineMeters,
  isWithinRadius,
} from './attendance-rules';
import { GeoPointDto, ListAttendanceQueryDto, OverrideAttendanceDto } from './dto/attendance.dto';

interface DoctorRef {
  id: string;
  fullName: string;
}

export interface AttendanceDay {
  id: string | null;
  doctorId: string;
  doctor: DoctorRef;
  date: string;
  status: AttendanceStatus | null;
  /** True when no record exists and the status was worked out from the schedule. */
  derived: boolean;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  checkInDistanceMeters: number | null;
  checkOutDistanceMeters: number | null;
  geofenceVerified: boolean;
  isManualOverride: boolean;
  overrideReason: string | null;
}

/**
 * Geolocation-verified attendance (owner: Urja). The server re-checks every check-in and check-out
 * against the clinic's location, so the browser's answer is never trusted on its own.
 */
@Injectable()
export class AttendanceService {
  constructor(private readonly dataSource: DataSource) {}

  // ---------- Doctor portal ----------

  async checkIn(user: AuthUser, point: GeoPointDto, ip: string | null): Promise<AttendanceDay> {
    const doctor = await this.linkedDoctor(user);
    const clinic = await this.clinicOf(user);
    const distance = await this.assertInsideClinic(clinic, point, user, doctor, 'check_in', ip);

    const clock = clinicClock(clinic.timezone, new Date());
    const schedules = await this.dataSource.getRepository(DoctorSchedule).find({
      where: { clinicId: clinic.id, doctorId: doctor.id, dayOfWeek: weekdayOf(clock.date), isActive: true },
    });
    const scheduledStart = schedules.length
      ? Math.min(...schedules.map((s) => parseClock(s.startTime)))
      : null;
    const status = classifyCheckIn(clock.minuteOfDay, scheduledStart);

    return this.dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(DoctorAttendance, {
        where: { doctorId: doctor.id, attendanceDate: clock.date },
        lock: { mode: 'pessimistic_write' },
      });
      if (existing) throw new ConflictException('You have already checked in today');

      const row = manager.create(DoctorAttendance, {
        clinicId: clinic.id,
        doctorId: doctor.id,
        attendanceDate: clock.date,
        checkInAt: new Date(),
        checkInLat: String(point.lat),
        checkInLng: String(point.lng),
        checkInDistanceMeters: distance,
        geofenceVerified: true,
        status,
        isManualOverride: false,
        overrideReason: null,
        overriddenByUserId: null,
      });
      try {
        await manager.save(row);
      } catch (err) {
        if (isDuplicateEntry(err)) throw new ConflictException('You have already checked in today');
        throw err;
      }

      await recordAudit(manager, {
        clinicId: clinic.id,
        actor: user,
        action: 'attendance.check_in',
        entityType: 'doctor_attendance',
        entityId: row.id,
        metadata: { doctorId: doctor.id, date: clock.date, status, distanceMeters: distance },
        ipAddress: ip,
      });

      return toDay(row, doctor);
    });
  }

  async checkOut(user: AuthUser, point: GeoPointDto, ip: string | null): Promise<AttendanceDay> {
    const doctor = await this.linkedDoctor(user);
    const clinic = await this.clinicOf(user);
    const distance = await this.assertInsideClinic(clinic, point, user, doctor, 'check_out', ip);
    const today = clinicClock(clinic.timezone, new Date()).date;

    return this.dataSource.transaction(async (manager) => {
      const row = await manager.findOne(DoctorAttendance, {
        where: { doctorId: doctor.id, attendanceDate: today },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row || !row.checkInAt) throw new ConflictException('Check in before you check out');
      if (row.checkOutAt) throw new ConflictException('You have already checked out today');

      row.checkOutAt = new Date();
      row.checkOutLat = String(point.lat);
      row.checkOutLng = String(point.lng);
      row.checkOutDistanceMeters = distance;
      await manager.save(row);

      await recordAudit(manager, {
        clinicId: clinic.id,
        actor: user,
        action: 'attendance.check_out',
        entityType: 'doctor_attendance',
        entityId: row.id,
        metadata: { doctorId: doctor.id, date: today, distanceMeters: distance },
        ipAddress: ip,
      });

      return toDay(row, doctor);
    });
  }

  /** The signed-in doctor's own days, including absences. */
  async ownHistory(user: AuthUser, from: string, to: string): Promise<{ items: AttendanceDay[] }> {
    const doctor = await this.linkedDoctor(user);
    const clinic = await this.clinicOf(user);
    const problem = attendanceRangeProblem(from, to);
    if (problem) throw new BadRequestException(problem);

    const items = await this.buildDays(clinic, [doctor], from, to);
    return { items };
  }

  // ---------- Clinic admin ----------

  async list(clinicId: string, query: ListAttendanceQueryDto) {
    const clinic = await this.dataSource.getRepository(Clinic).findOneByOrFail({ id: clinicId });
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
    const problem = attendanceRangeProblem(from, to);
    if (problem) throw new BadRequestException(problem);

    const doctors = await this.dataSource.getRepository(Doctor).find({
      where: { clinicId, ...(query.doctorId ? { id: query.doctorId } : {}) },
      order: { fullName: 'ASC' },
    });
    if (query.doctorId && doctors.length === 0) throw new NotFoundException('Doctor not found');

    const items = await this.buildDays(clinic, doctors, from, to);
    return { items, from, to, timezone: clinic.timezone };
  }

  /** Corrects a day's status. A reason is required, and the change is audited with the old status. */
  async override(clinicId: string, dto: OverrideAttendanceDto, actor: AuthUser, ip: string | null) {
    const clinic = await this.dataSource.getRepository(Clinic).findOneByOrFail({ id: clinicId });
    const today = clinicClock(clinic.timezone, new Date()).date;
    if (dto.date > today) {
      throw new BadRequestException('Attendance cannot be recorded for a future date');
    }

    const doctor = await this.dataSource
      .getRepository(Doctor)
      .findOne({ where: { id: dto.doctorId, clinicId } });
    if (!doctor) throw new NotFoundException('Doctor not found');

    const reason = dto.reason.trim();

    return this.dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(DoctorAttendance, {
        where: { doctorId: doctor.id, attendanceDate: dto.date },
        lock: { mode: 'pessimistic_write' },
      });
      const previous = existing?.status ?? null;

      let row: DoctorAttendance;
      if (existing) {
        existing.status = dto.status;
        existing.isManualOverride = true;
        existing.overrideReason = reason;
        existing.overriddenByUserId = actor.id;
        row = await manager.save(existing);
      } else {
        row = manager.create(DoctorAttendance, {
          clinicId,
          doctorId: doctor.id,
          attendanceDate: dto.date,
          checkInAt: null,
          checkOutAt: null,
          geofenceVerified: false,
          status: dto.status,
          isManualOverride: true,
          overrideReason: reason,
          overriddenByUserId: actor.id,
        });
        try {
          await manager.save(row);
        } catch (err) {
          if (isDuplicateEntry(err)) {
            throw new ConflictException('Attendance for this day was just recorded. Refresh and try again.');
          }
          throw err;
        }
      }

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'attendance.overridden',
        entityType: 'doctor_attendance',
        entityId: row.id,
        metadata: { doctorId: doctor.id, date: dto.date, from: previous, to: dto.status, reason },
        ipAddress: ip,
      });

      return toDay(row, doctor);
    });
  }

  // ---------- Shared ----------

  /**
   * One entry per doctor per day. Days with a record show it. Other past days show absent when the
   * doctor was rostered, and today or future days show no status yet.
   */
  private async buildDays(clinic: Clinic, doctors: DoctorRef[], from: string, to: string): Promise<AttendanceDay[]> {
    if (doctors.length === 0) return [];
    const doctorIds = doctors.map((d) => d.id);
    const today = clinicClock(clinic.timezone, new Date()).date;
    const manager = this.dataSource.manager;

    const [rows, schedules, dayOffs] = await Promise.all([
      manager.find(DoctorAttendance, {
        where: { clinicId: clinic.id, doctorId: In(doctorIds), attendanceDate: rangeOf(from, to) },
      }),
      manager.find(DoctorSchedule, {
        where: { clinicId: clinic.id, doctorId: In(doctorIds), isActive: true },
      }),
      manager.find(DoctorScheduleOverride, {
        where: {
          clinicId: clinic.id,
          doctorId: In(doctorIds),
          type: ScheduleOverrideType.DAY_OFF,
          overrideDate: rangeOf(from, to),
        },
      }),
    ]);

    const rowByKey = new Map(rows.map((r) => [`${r.doctorId}|${r.attendanceDate}`, r]));
    const rosteredDays = new Set(schedules.map((s) => `${s.doctorId}|${s.dayOfWeek}`));
    const dayOffKeys = new Set(dayOffs.map((o) => `${o.doctorId}|${o.overrideDate}`));

    const days: AttendanceDay[] = [];
    for (const date of enumerateDates(from, to)) {
      for (const doctor of doctors) {
        const key = `${doctor.id}|${date}`;
        const row = rowByKey.get(key);
        if (row) {
          days.push(toDay(row, doctor));
          continue;
        }
        const weekday = weekdayOf(date);
        const rostered =
          clinic.workingDays.includes(weekday) &&
          rosteredDays.has(`${doctor.id}|${weekday}`) &&
          !dayOffKeys.has(key);
        const { status, derived } = derivedStatus(date, today, rostered);
        days.push({
          id: null,
          doctorId: doctor.id,
          doctor,
          date,
          status,
          derived,
          checkInAt: null,
          checkOutAt: null,
          checkInDistanceMeters: null,
          checkOutDistanceMeters: null,
          geofenceVerified: false,
          isManualOverride: false,
          overrideReason: null,
        });
      }
    }
    return days;
  }

  /**
   * Refuses a request from outside the clinic's radius, and audits the attempt. Returns the distance.
   * The clinic must have a location set up first.
   */
  private async assertInsideClinic(
    clinic: Clinic,
    point: GeoPointDto,
    user: AuthUser,
    doctor: DoctorRef,
    action: 'check_in' | 'check_out',
    ip: string | null,
  ): Promise<number> {
    if (clinic.latitude === null || clinic.longitude === null) {
      throw new ConflictException('The clinic location is not set up yet. Ask the clinic admin to set it.');
    }
    const distance = haversineMeters(
      Number(clinic.latitude),
      Number(clinic.longitude),
      point.lat,
      point.lng,
    );
    const radius = clinic.attendanceRadiusMeters;
    if (isWithinRadius(distance, radius)) return distance;

    // Written on the shared manager, outside any transaction, so the refusal is kept.
    await recordAudit(this.dataSource.manager, {
      clinicId: clinic.id,
      actor: user,
      action: 'attendance.geofence_rejected',
      entityType: 'doctor',
      entityId: doctor.id,
      metadata: { action, distanceMeters: distance, radiusMeters: radius },
      ipAddress: ip,
    });
    throw new ForbiddenException(
      `You are about ${distance} m from the clinic. Check-in and check-out must be within ${radius} m.`,
    );
  }

  private async linkedDoctor(user: AuthUser): Promise<DoctorRef> {
    const doctor = await findLinkedDoctor(this.dataSource.manager, user);
    return { id: doctor.id, fullName: doctor.fullName };
  }

  private async clinicOf(user: AuthUser): Promise<Clinic> {
    return this.dataSource.getRepository(Clinic).findOneByOrFail({ id: user.clinicId ?? '' });
  }
}

function toDay(row: DoctorAttendance, doctor: DoctorRef): AttendanceDay {
  return {
    id: row.id,
    doctorId: row.doctorId,
    doctor,
    date: row.attendanceDate,
    status: row.status,
    derived: false,
    checkInAt: row.checkInAt,
    checkOutAt: row.checkOutAt,
    checkInDistanceMeters: row.checkInDistanceMeters,
    checkOutDistanceMeters: row.checkOutDistanceMeters,
    geofenceVerified: row.geofenceVerified,
    isManualOverride: row.isManualOverride,
    overrideReason: row.overrideReason,
  };
}

/** Dates are stored as DATE strings, so a BETWEEN on the same strings is correct. */
function rangeOf(from: string, to: string) {
  return Between(from, to);
}

function isDuplicateEntry(err: unknown): boolean {
  const code = (err as { code?: string; driverError?: { code?: string } })?.code;
  const driverCode = (err as { driverError?: { code?: string } })?.driverError?.code;
  return code === 'ER_DUP_ENTRY' || driverCode === 'ER_DUP_ENTRY';
}
