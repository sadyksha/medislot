/** Largest date range the audit viewer will return in one request. */
export const MAX_AUDIT_RANGE_DAYS = 31;

/** Adds whole days to a YYYY-MM-DD date. UTC arithmetic, so no daylight-saving shift. */
export function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Minutes the timezone is ahead of UTC at a given instant (negative when behind). */
function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const wallAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((wallAsUtc - instant.getTime()) / 60_000);
}

/** The UTC instant at which a clinic-local calendar day starts. */
export function clinicDayStartUtc(isoDate: string, timeZone: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const offset = offsetMinutes(new Date(guess), timeZone);
  return new Date(guess - offset * 60_000);
}

/** Returns a message when the range is reversed or longer than the maximum, otherwise null. */
export function auditRangeProblem(from: string, to: string): string | null {
  if (to < from) return 'to must be on or after from';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > MAX_AUDIT_RANGE_DAYS) return `The date range can be at most ${MAX_AUDIT_RANGE_DAYS} days`;
  return null;
}
