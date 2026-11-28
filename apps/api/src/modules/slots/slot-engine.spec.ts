import { clinicClock, formatClock, isIsoDate, parseClock, weekdayOf } from './clock';
import { computeDayAvailability, DayAvailabilityInput } from './slot-engine';

const base = (overrides: Partial<DayAvailabilityInput> = {}): DayAvailabilityInput => ({
  clinicOpen: true,
  windows: [{ startMinute: parseClock('09:00'), endMinute: parseClock('11:00'), slotDurationMinutes: 30 }],
  overrides: [],
  bookedIntervals: [],
  defaultSlotDurationMinutes: 30,
  earliestStartMinute: 0,
  ...overrides,
});

const starts = (slots: { startMinute: number }[]) => slots.map((s) => formatClock(s.startMinute));

describe('clock helpers', () => {
  it('parses and formats HH:mm and HH:mm:ss', () => {
    expect(parseClock('09:30')).toBe(570);
    expect(parseClock('17:05:00')).toBe(17 * 60 + 5);
    expect(formatClock(570)).toBe('09:30');
  });

  it('validates real calendar dates only', () => {
    expect(isIsoDate('2026-12-01')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false); // 2026 is not a leap year
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('01/12/2026')).toBe(false);
  });

  it('computes the weekday of a calendar date regardless of timezone', () => {
    expect(weekdayOf('2026-11-28')).toBe(6); // Saturday
    expect(weekdayOf('2026-11-29')).toBe(0); // Sunday
  });

  it('reads the clinic-local date and minute of day from an instant', () => {
    // 2026-11-28T20:30:00Z is 2026-11-29 02:15 in Asia/Kathmandu (UTC+05:45).
    const instant = new Date('2026-11-28T20:30:00Z');
    expect(clinicClock('Asia/Kathmandu', instant)).toEqual({
      date: '2026-11-29',
      minuteOfDay: 2 * 60 + 15,
    });
    expect(clinicClock('UTC', instant)).toEqual({ date: '2026-11-28', minuteOfDay: 20 * 60 + 30 });
  });
});

describe('computeDayAvailability', () => {
  it('generates consecutive slots across a weekly window', () => {
    const slots = computeDayAvailability(base());
    expect(starts(slots)).toEqual(['09:00', '09:30', '10:00', '10:30']);
  });

  it('drops a trailing partial slot that would overrun the window', () => {
    const slots = computeDayAvailability(
      base({
        windows: [{ startMinute: parseClock('09:00'), endMinute: parseClock('10:50'), slotDurationMinutes: 30 }],
      }),
    );
    // 10:30-11:00 would end after the 10:50 window end, so it is not offered.
    expect(starts(slots)).toEqual(['09:00', '09:30', '10:00']);
  });

  it('uses the per-window slot duration when provided', () => {
    const slots = computeDayAvailability(
      base({
        windows: [{ startMinute: parseClock('09:00'), endMinute: parseClock('10:00'), slotDurationMinutes: 20 }],
      }),
    );
    expect(starts(slots)).toEqual(['09:00', '09:20', '09:40']);
  });

  it('returns nothing when the clinic is closed that weekday', () => {
    expect(computeDayAvailability(base({ clinicOpen: false }))).toEqual([]);
  });

  it('returns nothing on a day_off override', () => {
    expect(
      computeDayAvailability(base({ overrides: [{ kind: 'day_off', startMinute: null, endMinute: null }] })),
    ).toEqual([]);
  });

  it('replaces weekly windows with custom_hours for that date', () => {
    const slots = computeDayAvailability(
      base({
        overrides: [
          { kind: 'custom_hours', startMinute: parseClock('14:00'), endMinute: parseClock('15:00') },
        ],
      }),
    );
    expect(starts(slots)).toEqual(['14:00', '14:30']);
  });

  it('removes slots overlapping a blocked_slot range', () => {
    const slots = computeDayAvailability(
      base({
        overrides: [
          { kind: 'blocked_slot', startMinute: parseClock('09:45'), endMinute: parseClock('10:15') },
        ],
      }),
    );
    // 09:30-10:00 and 10:00-10:30 both overlap the block; 09:00-09:30 and 10:30-11:00 do not.
    expect(starts(slots)).toEqual(['09:00', '10:30']);
  });

  it('removes slots that overlap an existing booking, including partial overlaps', () => {
    const slots = computeDayAvailability(
      base({
        bookedIntervals: [{ startMinute: parseClock('09:15'), endMinute: parseClock('09:45') }],
      }),
    );
    // 09:15-09:45 overlaps both the 09:00-09:30 and 09:30-10:00 slots.
    expect(starts(slots)).toEqual(['10:00', '10:30']);
  });

  it('treats back-to-back bookings as non-overlapping', () => {
    const slots = computeDayAvailability(
      base({
        bookedIntervals: [{ startMinute: parseClock('09:00'), endMinute: parseClock('09:30') }],
      }),
    );
    expect(starts(slots)).toEqual(['09:30', '10:00', '10:30']);
  });

  it('drops slots that start before the earliest bookable minute (today)', () => {
    const slots = computeDayAvailability(base({ earliestStartMinute: parseClock('09:31') }));
    expect(starts(slots)).toEqual(['10:00', '10:30']);
  });

  it('ignores malformed override ranges instead of producing bogus slots', () => {
    const slots = computeDayAvailability(
      base({
        overrides: [
          { kind: 'custom_hours', startMinute: parseClock('15:00'), endMinute: parseClock('14:00') },
          { kind: 'blocked_slot', startMinute: null, endMinute: null },
        ],
      }),
    );
    // Invalid custom_hours is ignored, so the weekly window is used unchanged.
    expect(starts(slots)).toEqual(['09:00', '09:30', '10:00', '10:30']);
  });

  it('merges overlapping windows without duplicating slot starts', () => {
    const slots = computeDayAvailability(
      base({
        windows: [
          { startMinute: parseClock('09:00'), endMinute: parseClock('10:00'), slotDurationMinutes: 30 },
          { startMinute: parseClock('09:30'), endMinute: parseClock('10:30'), slotDurationMinutes: 30 },
        ],
      }),
    );
    expect(starts(slots)).toEqual(['09:00', '09:30', '10:00']);
  });
});
