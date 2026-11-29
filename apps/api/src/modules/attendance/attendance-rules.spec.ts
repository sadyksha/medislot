import { AttendanceStatus } from '../../database/enums';
import {
  attendanceRangeProblem,
  classifyCheckIn,
  derivedStatus,
  haversineMeters,
  isWithinRadius,
  LATE_GRACE_MINUTES,
  MAX_ATTENDANCE_RANGE_DAYS,
} from './attendance-rules';

// Kathmandu reference point, used as the clinic location in the tests.
const CLINIC = { lat: 27.7172, lng: 85.324 };

describe('haversineMeters', () => {
  it('is zero for the same point', () => {
    expect(haversineMeters(CLINIC.lat, CLINIC.lng, CLINIC.lat, CLINIC.lng)).toBe(0);
  });

  it('is about 111 m for 0.001 degrees of latitude', () => {
    const d = haversineMeters(CLINIC.lat, CLINIC.lng, CLINIC.lat + 0.001, CLINIC.lng);
    expect(d).toBeGreaterThan(108);
    expect(d).toBeLessThan(114);
  });

  it('is symmetric', () => {
    const a = haversineMeters(27.7, 85.3, 27.8, 85.4);
    const b = haversineMeters(27.8, 85.4, 27.7, 85.3);
    expect(a).toBe(b);
  });
});

describe('geofence radius', () => {
  it('accepts a distance inside the radius and exactly on it', () => {
    expect(isWithinRadius(100, 150)).toBe(true);
    expect(isWithinRadius(150, 150)).toBe(true);
  });

  it('refuses a distance outside the radius', () => {
    expect(isWithinRadius(151, 150)).toBe(false);
  });
});

describe('check-in classification', () => {
  const START_9AM = 9 * 60;

  it('is present when checking in before the scheduled start', () => {
    expect(classifyCheckIn(8 * 60 + 55, START_9AM)).toBe(AttendanceStatus.PRESENT);
  });

  it('is present within the grace period', () => {
    expect(classifyCheckIn(START_9AM + LATE_GRACE_MINUTES, START_9AM)).toBe(AttendanceStatus.PRESENT);
  });

  it('is late after the grace period', () => {
    expect(classifyCheckIn(START_9AM + LATE_GRACE_MINUTES + 1, START_9AM)).toBe(AttendanceStatus.LATE);
  });

  it('is present when the doctor has no schedule that day', () => {
    expect(classifyCheckIn(23 * 60, null)).toBe(AttendanceStatus.PRESENT);
  });
});

describe('derived status for a day with no record', () => {
  it('is absent for a past day the doctor was rostered for', () => {
    expect(derivedStatus('2026-11-20', '2026-11-28', true)).toEqual({
      status: AttendanceStatus.ABSENT,
      derived: true,
    });
  });

  it('has no status for a past day the doctor was not rostered for', () => {
    expect(derivedStatus('2026-11-20', '2026-11-28', false)).toEqual({ status: null, derived: false });
  });

  it('has no status for today, because check-in may still happen', () => {
    expect(derivedStatus('2026-11-28', '2026-11-28', true)).toEqual({ status: null, derived: false });
  });

  it('has no status for a future day', () => {
    expect(derivedStatus('2026-12-01', '2026-11-28', true)).toEqual({ status: null, derived: false });
  });
});

describe('attendance range', () => {
  it(`allows up to ${MAX_ATTENDANCE_RANGE_DAYS} days, counting both ends`, () => {
    expect(attendanceRangeProblem('2026-11-01', '2026-11-30')).toBeNull(); // 30 days
    expect(attendanceRangeProblem('2026-11-01', '2026-12-01')).toBeNull(); // 31 days
    expect(attendanceRangeProblem('2026-11-01', '2026-12-02')).not.toBeNull(); // 32 days
  });

  it('refuses a range that ends before it starts', () => {
    expect(attendanceRangeProblem('2026-11-05', '2026-11-01')).not.toBeNull();
  });
});
