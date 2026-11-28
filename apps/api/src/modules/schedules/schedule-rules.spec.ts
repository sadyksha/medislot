import { parseClock } from '../slots/clock';
import {
  effectiveWindows,
  findOverrideConflicts,
  findScheduleConflicts,
  isWithinAny,
  validateOverride,
  validateWeeklyIntervals,
  WeeklyIntervalInput,
} from './schedule-rules';

const interval = (
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  slotDurationMinutes?: number | null,
): WeeklyIntervalInput => ({ dayOfWeek, startTime, endTime, slotDurationMinutes });

describe('validateWeeklyIntervals', () => {
  it('accepts two intervals on the same day that do not overlap', () => {
    expect(
      validateWeeklyIntervals([
        interval(1, '09:00', '13:00', 30),
        interval(1, '14:00', '17:00', 30),
      ]),
    ).toEqual([]);
  });

  it('accepts an empty week (every day off)', () => {
    expect(validateWeeklyIntervals([])).toEqual([]);
  });

  it('rejects an end time that is not after the start time', () => {
    const errors = validateWeeklyIntervals([interval(2, '10:00', '10:00')]);
    expect(errors).toEqual(['Day 2: 10:00 to 10:00 must end after it starts']);
  });

  it('rejects overlapping intervals on the same day', () => {
    const errors = validateWeeklyIntervals([
      interval(3, '09:00', '13:00'),
      interval(3, '12:30', '15:00'),
    ]);
    expect(errors).toContain('Day 3: working intervals must not overlap');
  });

  it('does not treat intervals on different days as overlapping', () => {
    expect(
      validateWeeklyIntervals([interval(1, '09:00', '13:00'), interval(2, '09:00', '13:00')]),
    ).toEqual([]);
  });

  it('rejects a slot duration that is not a multiple of 5 minutes', () => {
    const errors = validateWeeklyIntervals([interval(4, '09:00', '12:00', 7)]);
    expect(errors[0]).toMatch(/multiple of 5/);
  });

  it('rejects a slot duration longer than the interval', () => {
    const errors = validateWeeklyIntervals([interval(4, '09:00', '09:20', 30)]);
    expect(errors).toEqual(['Day 4: slot duration is longer than the working interval']);
  });

  it('rejects more than six intervals on one day', () => {
    const seven = Array.from({ length: 7 }, (_, i) =>
      interval(5, `${String(8 + i).padStart(2, '0')}:00`, `${String(8 + i).padStart(2, '0')}:30`),
    );
    expect(validateWeeklyIntervals(seven)).toContain('Day 5: at most 6 working intervals per day');
  });

  it('rejects day numbers outside 0 to 6', () => {
    expect(validateWeeklyIntervals([interval(7, '09:00', '10:00')])[0]).toMatch(/between 0/);
  });
});

describe('validateOverride', () => {
  it('allows day_off without times', () => {
    expect(validateOverride({ type: 'day_off' })).toEqual([]);
  });

  it('rejects day_off that includes a time range', () => {
    expect(validateOverride({ type: 'day_off', startTime: '09:00', endTime: '10:00' })).toEqual([
      'day_off must not include a start or end time',
    ]);
  });

  it('requires both times for blocked_slot and custom_hours', () => {
    expect(validateOverride({ type: 'blocked_slot', startTime: '09:00' })).toEqual([
      'blocked_slot needs both a start time and an end time',
    ]);
    expect(validateOverride({ type: 'custom_hours', startTime: '09:00', endTime: null })).toEqual([
      'custom_hours needs both a start time and an end time',
    ]);
  });

  it('rejects an end time that is not after the start time', () => {
    expect(validateOverride({ type: 'blocked_slot', startTime: '11:00', endTime: '10:00' })).toEqual([
      'End time must be after the start time',
    ]);
  });
});

describe('isWithinAny', () => {
  const window = { startMinute: parseClock('09:00'), endMinute: parseClock('13:00') };

  it('accepts a booking fully inside a window, including its edges', () => {
    expect(isWithinAny({ startMinute: 540, endMinute: 570 }, [window])).toBe(true);
    expect(isWithinAny({ startMinute: 720, endMinute: 780 }, [window])).toBe(true);
  });

  it('rejects a booking that starts before or runs past the window', () => {
    expect(isWithinAny({ startMinute: 530, endMinute: 570 }, [window])).toBe(false);
    expect(isWithinAny({ startMinute: 750, endMinute: 810 }, [window])).toBe(false);
  });

  it('accepts a booking inside any one of several windows', () => {
    const afternoon = { startMinute: parseClock('14:00'), endMinute: parseClock('17:00') };
    expect(isWithinAny({ startMinute: 900, endMinute: 930 }, [window, afternoon])).toBe(true);
  });
});

describe('effectiveWindows', () => {
  const weekly = [{ startMinute: 540, endMinute: 780 }];

  it('returns the weekly windows on an open day', () => {
    expect(effectiveWindows({ clinicOpen: true, weekly, overrides: [] })).toEqual(weekly);
  });

  it('returns nothing when the clinic is closed that weekday', () => {
    expect(effectiveWindows({ clinicOpen: false, weekly, overrides: [] })).toEqual([]);
  });

  it('returns nothing on a day_off', () => {
    expect(
      effectiveWindows({
        clinicOpen: true,
        weekly,
        overrides: [{ type: 'day_off', startMinute: null, endMinute: null }],
      }),
    ).toEqual([]);
  });

  it('replaces the weekly windows with custom_hours for that date', () => {
    expect(
      effectiveWindows({
        clinicOpen: true,
        weekly,
        overrides: [{ type: 'custom_hours', startMinute: 600, endMinute: 660 }],
      }),
    ).toEqual([{ startMinute: 600, endMinute: 660 }]);
  });

  it('ignores blocked_slot for the window calculation (bookings handle that separately)', () => {
    expect(
      effectiveWindows({
        clinicOpen: true,
        weekly,
        overrides: [{ type: 'blocked_slot', startMinute: 600, endMinute: 660 }],
      }),
    ).toEqual(weekly);
  });
});

describe('findOverrideConflicts', () => {
  const booking = (id: string, start: string, end: string) => ({
    id,
    date: '2030-01-07',
    startMinute: parseClock(start),
    endMinute: parseClock(end),
  });
  const weekly = [{ startMinute: parseClock('09:00'), endMinute: parseClock('13:00') }];
  const bookings = [booking('a', '09:00', '09:30'), booking('b', '10:00', '10:30')];

  it('flags every booking for a day_off', () => {
    const conflicts = findOverrideConflicts({
      override: { type: 'day_off', startMinute: null, endMinute: null },
      existing: [],
      weekly,
      clinicOpen: true,
      bookings,
    });
    expect(conflicts.map((b) => b.id)).toEqual(['a', 'b']);
  });

  it('flags only bookings that overlap a blocked slot', () => {
    const conflicts = findOverrideConflicts({
      override: { type: 'blocked_slot', startMinute: parseClock('10:15'), endMinute: parseClock('11:00') },
      existing: [],
      weekly,
      clinicOpen: true,
      bookings,
    });
    expect(conflicts.map((b) => b.id)).toEqual(['b']);
  });

  it('treats a booking touching the blocked range edge as not overlapping', () => {
    const conflicts = findOverrideConflicts({
      override: { type: 'blocked_slot', startMinute: parseClock('10:30'), endMinute: parseClock('11:00') },
      existing: [],
      weekly,
      clinicOpen: true,
      bookings,
    });
    expect(conflicts).toEqual([]);
  });

  it('flags bookings outside a custom_hours window', () => {
    const conflicts = findOverrideConflicts({
      override: { type: 'custom_hours', startMinute: parseClock('09:00'), endMinute: parseClock('10:00') },
      existing: [],
      weekly,
      clinicOpen: true,
      bookings,
    });
    expect(conflicts.map((b) => b.id)).toEqual(['b']);
  });
});

describe('findScheduleConflicts', () => {
  const booking = (id: string, date: string, start: string, end: string) => ({
    id,
    date,
    startMinute: parseClock(start),
    endMinute: parseClock(end),
  });

  // 2030-01-07 is a Monday (1); 2030-01-08 is a Tuesday (2).
  const bookings = [
    booking('mon', '2030-01-07', '10:00', '10:30'),
    booking('tue', '2030-01-08', '10:00', '10:30'),
  ];

  it('flags bookings on a weekday that is removed from the schedule', () => {
    const conflicts = findScheduleConflicts({
      intervals: [{ dayOfWeek: 1, startMinute: parseClock('09:00'), endMinute: parseClock('13:00') }],
      overrides: [],
      clinicWorkingDays: [1, 2, 3, 4, 5],
      bookings,
    });
    expect(conflicts.map((b) => b.id)).toEqual(['tue']);
  });

  it('flags bookings that fall outside the new hours for their day', () => {
    const conflicts = findScheduleConflicts({
      intervals: [{ dayOfWeek: 1, startMinute: parseClock('11:00'), endMinute: parseClock('13:00') }],
      overrides: [],
      clinicWorkingDays: [1, 2],
      bookings,
    });
    // Tuesday has no windows once the schedule only covers Monday, so both bookings conflict.
    expect(conflicts.map((b) => b.id)).toEqual(['mon', 'tue']);
  });

  it('respects a date override that already covers the booking', () => {
    const conflicts = findScheduleConflicts({
      intervals: [{ dayOfWeek: 1, startMinute: parseClock('11:00'), endMinute: parseClock('13:00') }],
      overrides: [
        {
          date: '2030-01-07',
          type: 'custom_hours',
          startMinute: parseClock('09:00'),
          endMinute: parseClock('11:00'),
        },
      ],
      clinicWorkingDays: [1, 2],
      bookings: [bookings[0]],
    });
    // Custom hours replace the weekly windows for that date, so 10:00 is inside 09:00-11:00.
    expect(conflicts).toEqual([]);
  });

  it('flags bookings on a clinic closed day', () => {
    const conflicts = findScheduleConflicts({
      intervals: [{ dayOfWeek: 1, startMinute: parseClock('09:00'), endMinute: parseClock('13:00') }],
      overrides: [],
      clinicWorkingDays: [2, 3],
      bookings: [bookings[0]],
    });
    expect(conflicts.map((b) => b.id)).toEqual(['mon']);
  });
});
