/**
 * Clinic-local clock helpers. Schedules, overrides, and bookings are stored as clinic-local
 * dates and times, so "today" and "now" must be evaluated in the clinic's IANA timezone.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

/** Day of week for a calendar date (0 = Sunday .. 6 = Saturday). Timezone independent. */
export function weekdayOf(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Converts "HH:mm" or "HH:mm:ss" to minutes after midnight. */
export function parseClock(value: string): number {
  const match = CLOCK_RE.exec(value);
  if (!match) {
    throw new Error(`Invalid clock time: ${value}`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Formats minutes after midnight as "HH:mm". */
export function formatClock(minutes: number): string {
  const hh = Math.floor(minutes / 60)
    .toString()
    .padStart(2, '0');
  const mm = (minutes % 60).toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function toDbClock(minutes: number): string {
  return `${formatClock(minutes)}:00`;
}

export interface ClinicClock {
  /** Today's date in the clinic timezone, YYYY-MM-DD. */
  date: string;
  /** Minutes after midnight in the clinic timezone. */
  minuteOfDay: number;
}

export function clinicClock(timeZone: string, now: Date): ClinicClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minuteOfDay: Number(get('hour')) * 60 + Number(get('minute')),
  };
}
