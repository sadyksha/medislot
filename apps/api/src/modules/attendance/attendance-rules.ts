import { AttendanceStatus } from '../../database/enums';

const EARTH_RADIUS_METERS = 6_371_000;

/** Minutes after the scheduled start that a check-in still counts as on time. */
export const LATE_GRACE_MINUTES = 10;

/** Great-circle distance in whole metres between two coordinates (Haversine formula). */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a))));
}

/** A point exactly on the radius counts as inside. */
export function isWithinRadius(distanceMeters: number, radiusMeters: number): boolean {
  return distanceMeters <= radiusMeters;
}

/**
 * Present if the doctor checks in by the scheduled start plus the grace period. Late after that.
 * With no schedule for the day, a check-in is present.
 */
export function classifyCheckIn(checkInMinute: number, scheduledStartMinute: number | null): AttendanceStatus {
  if (scheduledStartMinute === null) return AttendanceStatus.PRESENT;
  return checkInMinute > scheduledStartMinute + LATE_GRACE_MINUTES ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;
}

/**
 * Status shown for a day with no attendance row. A past day the doctor was rostered for, and
 * with no record, is absent. Today (not checked in yet) and future days have no status.
 */
export function derivedStatus(
  date: string,
  today: string,
  rostered: boolean,
): { status: AttendanceStatus | null; derived: boolean } {
  if (date < today && rostered) return { status: AttendanceStatus.ABSENT, derived: true };
  return { status: null, derived: false };
}

/** Every calendar date from `from` to `to`, both inclusive, as YYYY-MM-DD. */
export function enumerateDates(from: string, to: string): string[] {
  const dates: string[] = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= end; t += 86_400_000) {
    dates.push(new Date(t).toISOString().slice(0, 10));
  }
  return dates;
}

/** Maximum days for one attendance list. Smaller than bookings, because it is doctors times days. */
export const MAX_ATTENDANCE_RANGE_DAYS = 31;

export function attendanceRangeProblem(from: string, to: string): string | null {
  if (to < from) return 'to must be on or after from';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > MAX_ATTENDANCE_RANGE_DAYS) {
    return `The date range can be at most ${MAX_ATTENDANCE_RANGE_DAYS} days`;
  }
  return null;
}
