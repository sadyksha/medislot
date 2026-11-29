import type { CalendarRangeBooking } from 'types';
import { addDays } from '../../../lib/clinic-date';

export type CalendarView = 'month' | 'week' | 'day';

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function formatHour(hour: number): string {
  return `${pad2(hour)}:00`;
}

/** Sunday-starting week containing the given ISO date. */
export function startOfWeek(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return addDays(isoDate, -d.getUTCDay());
}

/** First day of the month (YYYY-MM-01) for the given ISO date. */
export function startOfMonth(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

export function addMonths(isoDate: string, delta: number): string {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7)) - 1;
  const d = new Date(Date.UTC(y, m + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-01`;
}

/** Visible calendar dates and API range for the current view. */
export function visibleRange(view: CalendarView, anchorDate: string): {
  from: string;
  to: string;
  days: string[];
  monthPrefix: string;
} {
  if (view === 'day') {
    return { from: anchorDate, to: anchorDate, days: [anchorDate], monthPrefix: anchorDate.slice(0, 7) };
  }

  if (view === 'week') {
    const start = startOfWeek(anchorDate);
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    return { from: days[0], to: days[6], days, monthPrefix: anchorDate.slice(0, 7) };
  }

  // Month view: full Sun–Sat rows (35 or 42 days)
  const firstOfMonth = startOfMonth(anchorDate);
  const gridStart = startOfWeek(firstOfMonth);
  const y = Number(anchorDate.slice(0, 4));
  const m = Number(anchorDate.slice(5, 7)) - 1;
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const leading = new Date(`${firstOfMonth}T00:00:00Z`).getUTCDay();
  const totalCells = leading + daysInMonth <= 35 ? 35 : 42;
  const days = Array.from({ length: totalCells }, (_, i) => addDays(gridStart, i));
  return { from: days[0], to: days[days.length - 1], days, monthPrefix: anchorDate.slice(0, 7) };
}

export function periodTitle(view: CalendarView, anchorDate: string, days: string[]): string {
  if (view === 'month') {
    const y = Number(anchorDate.slice(0, 4));
    const m = Number(anchorDate.slice(5, 7)) - 1;
    return `${MONTH_NAMES[m]} ${y}`;
  }
  if (view === 'week') {
    const first = new Date(`${days[0]}T00:00:00Z`);
    const last = new Date(`${days[6]}T00:00:00Z`);
    const fText = first.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const lText = last.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return `${fText} – ${lText}`;
  }
  const d = new Date(`${anchorDate}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export interface PositionedBooking {
  booking: CalendarRangeBooking;
  startMin: number;
  endMin: number;
  col: number;
  colCount: number;
}

/**
 * Standard calendar overlap layout (same algorithm as Google Calendar):
 * groups overlapping events into clusters and assigns each event a lane index and total lane count
 * so concurrent appointments sit side-by-side cleanly without overflowing horizontally.
 */
export function layoutDayBookings(bookings: CalendarRangeBooking[]): PositionedBooking[] {
  if (bookings.length === 0) return [];
  const items = bookings
    .map((booking) => ({
      booking,
      startMin: parseMinutes(booking.startTime),
      endMin: Math.max(parseMinutes(booking.endTime), parseMinutes(booking.startTime) + 15),
    }))
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const result: PositionedBooking[] = [];
  let cluster: typeof items = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const laneEnds: number[] = [];
    const placed: { item: (typeof items)[number]; col: number }[] = [];

    for (const item of cluster) {
      let col = laneEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = laneEnds.length;
        laneEnds.push(item.endMin);
      } else {
        laneEnds[col] = item.endMin;
      }
      placed.push({ item, col });
    }

    const colCount = laneEnds.length;
    for (const p of placed) {
      result.push({
        booking: p.item.booking,
        startMin: p.item.startMin,
        endMin: p.item.endMin,
        col: p.col,
        colCount,
      });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();

  return result;
}
