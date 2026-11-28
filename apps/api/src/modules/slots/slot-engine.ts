/**
 * Pure slot generation. No database or clock access: callers pass in the rules and bookings for
 * one clinic-local date, and get back the bookable start/end minutes.
 */

export type OverrideKind = 'day_off' | 'custom_hours' | 'blocked_slot';

export interface ScheduleWindow {
  startMinute: number;
  endMinute: number;
  /** Effective slot length for this window (schedule override or doctor default). */
  slotDurationMinutes: number;
}

export interface DayOverride {
  kind: OverrideKind;
  startMinute: number | null;
  endMinute: number | null;
}

export interface Interval {
  startMinute: number;
  endMinute: number;
}

export interface DayAvailabilityInput {
  /** False when the clinic's working days exclude this weekday. */
  clinicOpen: boolean;
  /** Active weekly schedule windows for this doctor and weekday. */
  windows: ScheduleWindow[];
  /** Overrides that apply to this exact calendar date. */
  overrides: DayOverride[];
  /** Non-cancelled bookings on this date (occupied time). */
  bookedIntervals: Interval[];
  /** Doctor's default slot length, used for custom_hours windows that have no duration of their own. */
  defaultSlotDurationMinutes: number;
  /** Slots starting before this minute are not bookable (0 for future dates, now+1 for today). */
  earliestStartMinute: number;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.startMinute < b.endMinute && a.endMinute > b.startMinute;
}

/**
 * Rules, in order:
 * 1. Clinic closed on this weekday -> no slots.
 * 2. A day_off override -> no slots.
 * 3. custom_hours overrides replace the weekly windows for that date.
 * 4. Otherwise the weekly schedule windows apply.
 * 5. blocked_slot overrides remove any slot they overlap.
 * 6. Non-cancelled bookings remove any slot they overlap.
 * 7. Slots that start before earliestStartMinute are dropped.
 */
export function computeDayAvailability(input: DayAvailabilityInput): Interval[] {
  if (!input.clinicOpen) return [];
  if (input.overrides.some((o) => o.kind === 'day_off')) return [];

  const customWindows: ScheduleWindow[] = input.overrides
    .filter((o) => o.kind === 'custom_hours' && isValidRange(o.startMinute, o.endMinute))
    .map((o) => ({
      startMinute: o.startMinute!,
      endMinute: o.endMinute!,
      slotDurationMinutes: input.defaultSlotDurationMinutes,
    }));

  const windows = customWindows.length > 0 ? customWindows : input.windows;

  const blocks: Interval[] = input.overrides
    .filter((o) => o.kind === 'blocked_slot' && isValidRange(o.startMinute, o.endMinute))
    .map((o) => ({ startMinute: o.startMinute!, endMinute: o.endMinute! }));

  const byStart = new Map<number, Interval>();

  for (const window of windows) {
    const duration = window.slotDurationMinutes;
    if (duration <= 0 || window.endMinute <= window.startMinute) continue;

    for (
      let start = window.startMinute;
      start + duration <= window.endMinute;
      start += duration
    ) {
      if (byStart.has(start)) continue;
      const slot: Interval = { startMinute: start, endMinute: start + duration };

      if (slot.startMinute < input.earliestStartMinute) continue;
      if (blocks.some((b) => overlaps(slot, b))) continue;
      if (input.bookedIntervals.some((b) => overlaps(slot, b))) continue;

      byStart.set(start, slot);
    }
  }

  return [...byStart.values()].sort((a, b) => a.startMinute - b.startMinute);
}

function isValidRange(start: number | null, end: number | null): start is number {
  return start !== null && end !== null && end > start;
}
