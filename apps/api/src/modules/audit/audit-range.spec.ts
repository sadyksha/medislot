import { auditRangeProblem, clinicDayStartUtc, shiftDate } from './audit-range';

describe('audit-range', () => {
  describe('clinicDayStartUtc', () => {
    it('starts a Nepal day at 18:15 UTC the day before (UTC+5:45, no daylight saving)', () => {
      expect(clinicDayStartUtc('2026-11-28', 'Asia/Kathmandu').toISOString()).toBe('2026-11-27T18:15:00.000Z');
    });

    it('starts a UTC day at midnight UTC', () => {
      expect(clinicDayStartUtc('2026-11-28', 'UTC').toISOString()).toBe('2026-11-28T00:00:00.000Z');
    });

    it('starts a day behind UTC later in the UTC day (New York, UTC-5 in November)', () => {
      expect(clinicDayStartUtc('2026-11-28', 'America/New_York').toISOString()).toBe('2026-11-28T05:00:00.000Z');
    });
  });

  describe('shiftDate', () => {
    it('moves across month and year boundaries', () => {
      expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
      expect(shiftDate('2027-01-01', -1)).toBe('2026-12-31');
      expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
    });
  });

  describe('auditRangeProblem', () => {
    it('accepts one day and a full 31-day range', () => {
      expect(auditRangeProblem('2026-11-28', '2026-11-28')).toBeNull();
      expect(auditRangeProblem('2026-11-01', '2026-12-01')).toBeNull();
    });

    it('refuses a reversed range and a range over 31 days', () => {
      expect(auditRangeProblem('2026-11-28', '2026-11-27')).toMatch(/on or after/);
      expect(auditRangeProblem('2026-11-01', '2026-12-02')).toMatch(/at most 31 days/);
    });
  });
});
