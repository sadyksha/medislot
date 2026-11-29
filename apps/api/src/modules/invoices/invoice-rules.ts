import { clinicClock, isIsoDate } from '../slots/clock';

/**
 * Pure invoicing and earnings rules. No database or Nest imports, so these are unit-tested directly.
 * Money is handled as integer minor units (pence, cents) to avoid floating-point drift.
 */

export const MAX_RANGE_DAYS = 366;

export function toMinorUnits(amount: string | number): number {
  const value = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(value)) throw new Error(`Invalid amount: ${amount}`);
  return Math.round(value * 100);
}

export function fromMinorUnits(minor: number): string {
  return (minor / 100).toFixed(2);
}

export function totalAmount(consultationFee: string, additionalCharges: string): string {
  return fromMinorUnits(toMinorUnits(consultationFee) + toMinorUnits(additionalCharges));
}

export function invoiceNumberPrefix(year: number): string {
  return `INV-${year}-`;
}

export function formatInvoiceNumber(year: number, sequence: number): string {
  return `${invoiceNumberPrefix(year)}${String(sequence).padStart(4, '0')}`;
}

/** Next sequence for the year, based on the highest existing number. Gaps from deletions are never reused. */
export function nextInvoiceSequence(existingNumbers: string[], year: number): number {
  const prefix = invoiceNumberPrefix(year);
  let highest = 0;
  for (const number of existingNumbers) {
    if (!number.startsWith(prefix)) continue;
    const sequence = Number(number.slice(prefix.length));
    if (Number.isInteger(sequence) && sequence > highest) highest = sequence;
  }
  return highest + 1;
}

export interface DateRange {
  from: string; // YYYY-MM-DD, clinic-local, inclusive
  to: string; // YYYY-MM-DD, clinic-local, inclusive
}

/** Returns an error message when the range is invalid, or null when it is usable. */
export function validateRange(range: DateRange): string | null {
  if (!isIsoDate(range.from) || !isIsoDate(range.to)) return 'Dates must be valid YYYY-MM-DD values';
  if (range.from > range.to) return '"from" must be on or before "to"';
  if (enumerateDates(range).length > MAX_RANGE_DAYS) return `The range can be at most ${MAX_RANGE_DAYS} days`;
  return null;
}

/** Every calendar date in the range, inclusive. */
export function enumerateDates(range: DateRange): string[] {
  const [fy, fm, fd] = range.from.split('-').map(Number);
  const [ty, tm, td] = range.to.split('-').map(Number);
  const start = Date.UTC(fy, fm - 1, fd);
  const end = Date.UTC(ty, tm - 1, td);
  const days: string[] = [];
  for (let t = start; t <= end; t += 24 * 60 * 60 * 1000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** UTC instant at the start of `dayOffset` days after the given calendar date. Used to pre-filter rows. */
export function utcBound(isoDate: string, dayOffset: number): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dayOffset));
}

export interface EarningsRow {
  at: Date;
  amount: string;
  doctorId: string;
  doctorName: string;
}

export interface EarningsBucket {
  count: number;
  amount: string;
}

export interface EarningsSummary {
  collected: EarningsBucket;
  outstanding: EarningsBucket;
  days: Array<EarningsBucket & { date: string }>;
  doctors: Array<EarningsBucket & { doctorId: string; fullName: string }>;
}

/**
 * Groups rows by clinic-local date. `paid` rows are filtered by paid time, and `unpaid` rows by
 * created time. Days with no activity are included so the daily table has no gaps.
 */
export function summarizeEarnings(
  paid: EarningsRow[],
  unpaid: EarningsRow[],
  range: DateRange & { timeZone: string },
): EarningsSummary {
  const dates = enumerateDates(range);
  const inRange = new Set(dates);
  const dayTotals = new Map<string, { count: number; minor: number }>(
    dates.map((date) => [date, { count: 0, minor: 0 }]),
  );
  const doctorTotals = new Map<string, { fullName: string; count: number; minor: number }>();

  let collectedCount = 0;
  let collectedMinor = 0;
  for (const row of paid) {
    const date = clinicClock(range.timeZone, row.at).date;
    if (!inRange.has(date)) continue;

    const minor = toMinorUnits(row.amount);
    collectedCount += 1;
    collectedMinor += minor;

    const day = dayTotals.get(date)!;
    day.count += 1;
    day.minor += minor;

    const doctor = doctorTotals.get(row.doctorId) ?? { fullName: row.doctorName, count: 0, minor: 0 };
    doctor.count += 1;
    doctor.minor += minor;
    doctorTotals.set(row.doctorId, doctor);
  }

  let outstandingCount = 0;
  let outstandingMinor = 0;
  for (const row of unpaid) {
    const date = clinicClock(range.timeZone, row.at).date;
    if (!inRange.has(date)) continue;
    outstandingCount += 1;
    outstandingMinor += toMinorUnits(row.amount);
  }

  return {
    collected: { count: collectedCount, amount: fromMinorUnits(collectedMinor) },
    outstanding: { count: outstandingCount, amount: fromMinorUnits(outstandingMinor) },
    days: dates.map((date) => {
      const day = dayTotals.get(date)!;
      return { date, count: day.count, amount: fromMinorUnits(day.minor) };
    }),
    doctors: [...doctorTotals.entries()]
      .map(([doctorId, d]) => ({ doctorId, fullName: d.fullName, count: d.count, amount: fromMinorUnits(d.minor) }))
      .sort((a, b) => toMinorUnits(b.amount) - toMinorUnits(a.amount)),
  };
}
