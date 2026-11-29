/** Today's date (YYYY-MM-DD) in the clinic's timezone, falling back to the browser's zone. */
export function todayInTimezone(timeZone?: string | null): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone ?? undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** "Sat, 28 Nov 2026". The date is a calendar day, so it is formatted in UTC to avoid a shift. */
export function formatDay(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Clock time of an ISO timestamp in the clinic's timezone, e.g. "09:14". */
export function formatClockIn(iso: string | null, timeZone?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timeZone ?? undefined,
  });
}

/** Adds whole days to a YYYY-MM-DD date. Done in UTC, so no daylight-saving shift is possible. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
