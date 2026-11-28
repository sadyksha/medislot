import type { OverrideType, WeeklyInterval } from 'types';
import type { WeeklyIntervalPayload } from 'api';

/** Monday-first order for display. Values are JavaScript weekday numbers (0 = Sunday). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const DAY_LABELS: Record<number, string> = {
  0: 'Sunday',
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

export const MAX_INTERVALS_PER_DAY = 6;
export const SLOT_LENGTH_OPTIONS = [10, 15, 20, 30, 40, 45, 60] as const;

export interface EditorInterval {
  startTime: string;
  endTime: string;
}

export interface EditorDay {
  dayOfWeek: number;
  enabled: boolean;
  /** Empty string means "use the doctor's default slot length". */
  slotDuration: string;
  intervals: EditorInterval[];
}

const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Builds one editor row per weekday (0..6) from the saved intervals. */
export function toEditorDays(intervals: WeeklyInterval[]): EditorDay[] {
  return [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => {
    const rows = intervals
      .filter((i) => i.dayOfWeek === dayOfWeek)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const slot = rows.find((r) => r.slotDurationMinutes)?.slotDurationMinutes;
    return {
      dayOfWeek,
      enabled: rows.length > 0,
      slotDuration: slot ? String(slot) : '',
      intervals: rows.map((r) => ({ startTime: r.startTime, endTime: r.endTime })),
    };
  });
}

/** Flattens enabled days into the API payload. Disabled days are simply omitted (day off). */
export function toPayload(days: EditorDay[]): WeeklyIntervalPayload[] {
  return days.flatMap((day) =>
    day.enabled
      ? day.intervals.map((interval) => ({
          dayOfWeek: day.dayOfWeek,
          startTime: interval.startTime,
          endTime: interval.endTime,
          slotDurationMinutes: day.slotDuration ? Number(day.slotDuration) : null,
        }))
      : [],
  );
}

/**
 * Client-side checks that mirror the API rules so the admin gets immediate feedback.
 * The server is still the source of truth. Returns the first error for each day.
 */
export function validateDays(days: EditorDay[], clinicWorkingDays: number[]): Record<number, string> {
  const errors: Record<number, string> = {};

  for (const day of days) {
    if (!day.enabled) continue;
    const label = DAY_LABELS[day.dayOfWeek];

    if (!clinicWorkingDays.includes(day.dayOfWeek)) {
      errors[day.dayOfWeek] = `The clinic is closed on ${label}s`;
      continue;
    }
    if (day.intervals.length === 0) {
      errors[day.dayOfWeek] = 'Add at least one working interval, or switch the day off';
      continue;
    }
    if (day.intervals.length > MAX_INTERVALS_PER_DAY) {
      errors[day.dayOfWeek] = `At most ${MAX_INTERVALS_PER_DAY} intervals per day`;
      continue;
    }

    const sorted = [...day.intervals].sort((a, b) => a.startTime.localeCompare(b.startTime));
    let problem: string | undefined;

    for (const [index, interval] of sorted.entries()) {
      if (!CLOCK_RE.test(interval.startTime) || !CLOCK_RE.test(interval.endTime)) {
        problem = 'Enter both start and end times';
        break;
      }
      if (toMinutes(interval.endTime) <= toMinutes(interval.startTime)) {
        problem = `${interval.startTime} to ${interval.endTime} must end after it starts`;
        break;
      }
      if (index > 0 && interval.startTime < sorted[index - 1].endTime) {
        problem = 'Working intervals must not overlap';
        break;
      }
      if (day.slotDuration) {
        const length = toMinutes(interval.endTime) - toMinutes(interval.startTime);
        if (Number(day.slotDuration) > length) {
          problem = 'Slot length is longer than an interval';
          break;
        }
      }
    }

    if (problem) errors[day.dayOfWeek] = problem;
  }

  return errors;
}

/** Stable string used to detect unsaved edits. */
export function snapshotOf(days: EditorDay[]): string {
  return JSON.stringify(days);
}

export const OVERRIDE_TYPE_LABELS: Record<OverrideType, string> = {
  day_off: 'Day off',
  custom_hours: 'Custom hours',
  blocked_slot: 'Blocked time',
};

export const OVERRIDE_TYPE_HELP: Record<OverrideType, string> = {
  day_off: 'The doctor is not available all day. Existing bookings are kept and listed for you to resolve.',
  custom_hours: 'Replaces the weekly hours for this date only.',
  blocked_slot: 'Removes a time range from this date. Existing bookings are kept and listed for you to resolve.',
};

/** Local calendar date as YYYY-MM-DD. */
export function todayIso(): string {
  return addDaysIso(localIso(new Date()), 0);
}

function localIso(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** "Mon, 7 Jan 2030" */
export function formatDateLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatTimeRange(start: string | null, end: string | null): string {
  if (!start || !end) return 'Whole day';
  return `${start} – ${end}`;
}

export function describeBookingStatus(status: string): string {
  return status.replace(/_/g, ' ');
}
