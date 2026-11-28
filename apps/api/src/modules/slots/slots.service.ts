import { Injectable } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import {
  Booking,
  Clinic,
  Doctor,
  DoctorSchedule,
  DoctorScheduleOverride,
} from '../../database/entities';
import { BookingStatus } from '../../database/enums';
import { clinicClock, parseClock, weekdayOf } from './clock';
import { computeDayAvailability, Interval, DayOverride, ScheduleWindow } from './slot-engine';

export interface DayAvailability {
  date: string;
  timezone: string;
  slotDurationMinutes: number;
  slots: Interval[];
}

export interface GetAvailabilityOptions {
  clinic: Clinic;
  doctor: Doctor;
  /** Clinic-local calendar date, YYYY-MM-DD. */
  date: string;
  now: Date;
  /**
   * Take row locks on the day's bookings. Use this inside the booking transaction, after the
   * doctor row is locked, so the availability check and the insert see the same committed state.
   */
  lockBookings?: boolean;
}

@Injectable()
export class SlotsService {
  /**
   * Returns the bookable slots for one doctor on one clinic-local date.
   * Pass a transactional EntityManager when the result will be used to write a booking.
   */
  async getAvailability(
    manager: EntityManager,
    options: GetAvailabilityOptions,
  ): Promise<DayAvailability> {
    const { clinic, doctor, date, now, lockBookings } = options;
    const clock = clinicClock(clinic.timezone, now);
    const base = {
      date,
      timezone: clinic.timezone,
      slotDurationMinutes: doctor.slotDurationMinutes,
    };

    // Past dates have no slots. Today starts at the next whole minute.
    if (date < clock.date) {
      return { ...base, slots: [] };
    }
    const earliestStartMinute = date === clock.date ? clock.minuteOfDay + 1 : 0;

    const weekday = weekdayOf(date);
    const clinicOpen = clinic.workingDays.includes(weekday);

    const [schedules, overrides, bookings] = await Promise.all([
      clinicOpen
        ? manager.find(DoctorSchedule, {
            where: {
              clinicId: clinic.id,
              doctorId: doctor.id,
              dayOfWeek: weekday,
              isActive: true,
            },
          })
        : Promise.resolve([] as DoctorSchedule[]),
      manager.find(DoctorScheduleOverride, {
        where: { clinicId: clinic.id, doctorId: doctor.id, overrideDate: date },
      }),
      manager.find(Booking, {
        where: {
          clinicId: clinic.id,
          doctorId: doctor.id,
          bookingDate: date,
          status: Not(BookingStatus.CANCELLED),
        },
        select: { id: true, startTime: true, endTime: true },
        lock: lockBookings ? { mode: 'pessimistic_write' } : undefined,
      }),
    ]);

    const windows: ScheduleWindow[] = schedules.map((s) => ({
      startMinute: parseClock(s.startTime),
      endMinute: parseClock(s.endTime),
      slotDurationMinutes: s.slotDurationMinutes ?? doctor.slotDurationMinutes,
    }));

    const dayOverrides: DayOverride[] = overrides.map((o) => ({
      kind: o.type,
      startMinute: o.startTime ? parseClock(o.startTime) : null,
      endMinute: o.endTime ? parseClock(o.endTime) : null,
    }));

    const slots = computeDayAvailability({
      clinicOpen,
      windows,
      overrides: dayOverrides,
      bookedIntervals: bookings.map((b) => ({
        startMinute: parseClock(b.startTime),
        endMinute: parseClock(b.endTime),
      })),
      defaultSlotDurationMinutes: doctor.slotDurationMinutes,
      earliestStartMinute,
    });

    return { ...base, slots };
  }
}
