import { BookingStatus } from '../../database/enums';

/**
 * Staff progress through a visit. Cancel and reschedule are separate actions (see isOpenForChange).
 */
const PROGRESS: Record<BookingStatus, BookingStatus[]> = {
  [BookingStatus.CONFIRMED]: [BookingStatus.ARRIVED, BookingStatus.NO_SHOW],
  [BookingStatus.ARRIVED]: [BookingStatus.IN_SESSION, BookingStatus.NO_SHOW],
  [BookingStatus.IN_SESSION]: [BookingStatus.COMPLETED],
  [BookingStatus.COMPLETED]: [],
  [BookingStatus.NO_SHOW]: [],
  [BookingStatus.CANCELLED]: [],
};

export function canProgressTo(from: BookingStatus, to: BookingStatus): boolean {
  return PROGRESS[from].includes(to);
}

/** Cancel and reschedule are allowed only while the patient is still expected to attend. */
export function isOpenForChange(status: BookingStatus): boolean {
  return status === BookingStatus.CONFIRMED;
}

/** Bookings before today (clinic-local) are history and cannot be changed. */
export function isPastDate(bookingDate: string, today: string): boolean {
  return bookingDate < today;
}

export const MAX_LIST_RANGE_DAYS = 93;

/** Returns a message when a list range is invalid, or null when it is fine. Both dates are inclusive. */
export function listRangeProblem(from: string, to: string): string | null {
  if (to < from) return 'to must be on or after from';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > MAX_LIST_RANGE_DAYS) {
    return `The date range can be at most ${MAX_LIST_RANGE_DAYS} days`;
  }
  return null;
}

/** Escapes LIKE wildcards so a search for "50%" or "a_b" matches literally. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
