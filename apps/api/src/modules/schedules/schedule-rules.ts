/**
 * Pure scheduling rules for doctor weekly schedules and date overrides.
 * No database or framework imports, so every rule can be unit-tested directly.
 */

import { parseClock, weekdayOf } from '../slots/clock';

export const SLOT_MIN_MINUTES = 5;
export const SLOT_MAX_MINUTES = 120;
export const SLOT_STEP_MINUTES = 5;
export const MAX_INTERVALS_PER_DAY = 6;

export interface Window {
  startMinute: number;
  endMinute: number;
}

export interface WeeklyIntervalInput {
  dayOfWeek: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  slotDurationMinutes?: number | null;
}

export interface OverrideRuleInput {
  type: 'day_off' | 'custom_hours' | 'blocked_slot';
  startTime?: string | null;
  endTime?: string | null;
}

/** Returns human-readable errors. An empty array means the weekly schedule is valid. */
export function validateWeeklyIntervals(items: WeeklyIntervalInput[]): string[] {
  const errors: string[] = [];
  const byDay = new Map<number, Window[]>();

  for (const item of items) {
    const label = `Day ${item.dayOfWeek}`;
    if (!Number.isInteger(item.dayOfWeek) || item.dayOfWeek < 0 || item.dayOfWeek > 6) {
      errors.push(`${label}: dayOfWeek must be between 0 (Sunday) and 6 (Saturday)`);
      continue;
    }

    const window = { startMinute: parseClock(item.startTime), endMinute: parseClock(item.endTime) };
    if (window.endMinute <= window.startMinute) {
      errors.push(`${label}: ${item.startTime} to ${item.endTime} must end after it starts`);
      continue;
    }

    const duration = item.slotDurationMinutes;
    if (duration !== undefined && duration !== null) {
      if (
        duration < SLOT_MIN_MINUTES ||
        duration > SLOT_MAX_MINUTES ||
        duration % SLOT_STEP_MINUTES !== 0
      ) {
        errors.push(
          `${label}: slot duration must be a multiple of ${SLOT_STEP_MINUTES} between ${SLOT_MIN_MINUTES} and ${SLOT_MAX_MINUTES} minutes`,
        );
      } else if (duration > window.endMinute - window.startMinute) {
        errors.push(`${label}: slot duration is longer than the working interval`);
      }
    }

    const list = byDay.get(item.dayOfWeek) ?? [];
    list.push(window);
    byDay.set(item.dayOfWeek, list);
  }

  for (const [day, windows] of byDay) {
    if (windows.length > MAX_INTERVALS_PER_DAY) {
      errors.push(`Day ${day}: at most ${MAX_INTERVALS_PER_DAY} working intervals per day`);
    }
    const sorted = [...windows].sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startMinute < sorted[i - 1].endMinute) {
        errors.push(`Day ${day}: working intervals must not overlap`);
        break;
      }
    }
  }

  return [...new Set(errors)];
}

/** Returns human-readable errors for a date override. */
export function validateOverride(input: OverrideRuleInput): string[] {
  const hasStart = input.startTime !== undefined && input.startTime !== null;
  const hasEnd = input.endTime !== undefined && input.endTime !== null;

  if (input.type === 'day_off') {
    return hasStart || hasEnd ? ['day_off must not include a start or end time'] : [];
  }

  if (!hasStart || !hasEnd) {
    return [`${input.type} needs both a start time and an end time`];
  }
  const start = parseClock(input.startTime!);
  const end = parseClock(input.endTime!);
  return end <= start ? ['End time must be after the start time'] : [];
}

/** True when `inner` lies entirely inside at least one of `outers`. */
export function isWithinAny(inner: Window, outers: Window[]): boolean {
  return outers.some((o) => inner.startMinute >= o.startMinute && inner.endMinute <= o.endMinute);
}

export interface DayRules {
  clinicOpen: boolean;
  weekly: Window[];
  overrides: { type: 'day_off' | 'custom_hours' | 'blocked_slot'; startMinute: number | null; endMinute: number | null }[];
}

/**
 * Working windows that apply to one date, mirroring the slot engine:
 * clinic closed or day_off -> none; custom_hours replaces the weekly windows; otherwise weekly.
 */
export function effectiveWindows(rules: DayRules): Window[] {
  if (!rules.clinicOpen) return [];
  if (rules.overrides.some((o) => o.type === 'day_off')) return [];

  const custom = rules.overrides
    .filter(
      (o) =>
        o.type === 'custom_hours' &&
        o.startMinute !== null &&
        o.endMinute !== null &&
        o.endMinute > o.startMinute,
    )
    .map((o) => ({ startMinute: o.startMinute!, endMinute: o.endMinute! }));

  return custom.length > 0 ? custom : rules.weekly;
}

/** True when two half-open ranges share any minute. */
export function overlapsWindow(a: Window, b: Window): boolean {
  return a.startMinute < b.endMinute && a.endMinute > b.startMinute;
}

export interface BookingWindow extends Window {
  id: string;
  /** Clinic-local date, YYYY-MM-DD. */
  date: string;
}

export interface StoredOverride {
  type: 'day_off' | 'custom_hours' | 'blocked_slot';
  startMinute: number | null;
  endMinute: number | null;
}

/**
 * Existing bookings that would be affected by adding `override` to a single date.
 * - blocked_slot: bookings that overlap the blocked range.
 * - day_off / custom_hours: bookings that fall outside the windows the date would have afterwards.
 * Bookings are returned, never cancelled. The caller decides how to resolve them.
 */
export function findOverrideConflicts<B extends Window>(params: {
  override: StoredOverride;
  existing: StoredOverride[];
  weekly: Window[];
  clinicOpen: boolean;
  bookings: B[];
}): B[] {
  const { override, existing, weekly, clinicOpen, bookings } = params;

  if (override.type === 'blocked_slot') {
    if (override.startMinute === null || override.endMinute === null) return [];
    const blocked = { startMinute: override.startMinute, endMinute: override.endMinute };
    return bookings.filter((b) => overlapsWindow(b, blocked));
  }

  const windows = effectiveWindows({
    clinicOpen,
    weekly,
    overrides: [...existing, override],
  });
  return bookings.filter((b) => !isWithinAny(b, windows));
}

/**
 * Existing bookings that would fall outside the working hours if `intervals` replaced the
 * doctor's weekly schedule. Date overrides and clinic working days are respected.
 */
export function findScheduleConflicts<B extends BookingWindow>(params: {
  intervals: { dayOfWeek: number; startMinute: number; endMinute: number }[];
  overrides: (StoredOverride & { date: string })[];
  clinicWorkingDays: number[];
  bookings: B[];
}): B[] {
  const { intervals, overrides, clinicWorkingDays, bookings } = params;

  return bookings.filter((b) => {
    const day = weekdayOf(b.date);
    const windows = effectiveWindows({
      clinicOpen: clinicWorkingDays.includes(day),
      weekly: intervals
        .filter((i) => i.dayOfWeek === day)
        .map((i) => ({ startMinute: i.startMinute, endMinute: i.endMinute })),
      overrides: overrides.filter((o) => o.date === b.date),
    });
    return !isWithinAny(b, windows);
  });
}
