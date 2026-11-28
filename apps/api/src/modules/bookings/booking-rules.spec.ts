import { BookingStatus } from '../../database/enums';
import {
  canProgressTo,
  escapeLike,
  isOpenForChange,
  isPastDate,
  listRangeProblem,
  MAX_LIST_RANGE_DAYS,
} from './booking-rules';

describe('booking progress rules', () => {
  it('walks a visit forward: confirmed, arrived, in session, completed', () => {
    expect(canProgressTo(BookingStatus.CONFIRMED, BookingStatus.ARRIVED)).toBe(true);
    expect(canProgressTo(BookingStatus.ARRIVED, BookingStatus.IN_SESSION)).toBe(true);
    expect(canProgressTo(BookingStatus.IN_SESSION, BookingStatus.COMPLETED)).toBe(true);
  });

  it('allows no-show only before the visit has started', () => {
    expect(canProgressTo(BookingStatus.CONFIRMED, BookingStatus.NO_SHOW)).toBe(true);
    expect(canProgressTo(BookingStatus.ARRIVED, BookingStatus.NO_SHOW)).toBe(true);
    expect(canProgressTo(BookingStatus.IN_SESSION, BookingStatus.NO_SHOW)).toBe(false);
  });

  it('never moves backwards or skips a step', () => {
    expect(canProgressTo(BookingStatus.ARRIVED, BookingStatus.CONFIRMED)).toBe(false);
    expect(canProgressTo(BookingStatus.CONFIRMED, BookingStatus.COMPLETED)).toBe(false);
  });

  it('treats completed, no-show, and cancelled as final', () => {
    for (const from of [BookingStatus.COMPLETED, BookingStatus.NO_SHOW, BookingStatus.CANCELLED]) {
      for (const to of Object.values(BookingStatus)) {
        expect(canProgressTo(from, to)).toBe(false);
      }
    }
  });
});

describe('change window', () => {
  it('only a confirmed booking can be cancelled or rescheduled', () => {
    expect(isOpenForChange(BookingStatus.CONFIRMED)).toBe(true);
    expect(isOpenForChange(BookingStatus.ARRIVED)).toBe(false);
    expect(isOpenForChange(BookingStatus.CANCELLED)).toBe(false);
  });

  it('treats dates before today as past, and today as not past', () => {
    expect(isPastDate('2026-11-27', '2026-11-28')).toBe(true);
    expect(isPastDate('2026-11-28', '2026-11-28')).toBe(false);
  });
});

describe('list range', () => {
  it('accepts a single day and a full allowed range', () => {
    expect(listRangeProblem('2026-12-01', '2026-12-01')).toBeNull();
    expect(listRangeProblem('2026-12-01', '2027-02-28')).toBeNull(); // 90 days
  });

  it('rejects a range that ends before it starts', () => {
    expect(listRangeProblem('2026-12-05', '2026-12-01')).toBe('to must be on or after from');
  });

  it(`rejects ranges longer than ${MAX_LIST_RANGE_DAYS} days, counting both ends`, () => {
    // 2026-01-01 to 2026-04-03 is 93 days inclusive, which is allowed.
    expect(listRangeProblem('2026-01-01', '2026-04-03')).toBeNull();
    // One more day is 94, which is refused.
    expect(listRangeProblem('2026-01-01', '2026-04-04')).not.toBeNull();
  });
});

describe('search escaping', () => {
  it('escapes LIKE wildcards so they match literally', () => {
    expect(escapeLike('50%')).toBe('50\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
    expect(escapeLike('back\\slash')).toBe('back\\\\slash');
  });
});
