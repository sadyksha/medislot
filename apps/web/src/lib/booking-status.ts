import type { BookingStatus } from 'types';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  confirmed: 'Confirmed',
  arrived: 'Arrived',
  in_session: 'In session',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

export const BOOKING_STATUS_TONE: Record<BookingStatus, Tone> = {
  confirmed: 'info',
  arrived: 'warning',
  in_session: 'warning',
  completed: 'success',
  no_show: 'danger',
  cancelled: 'neutral',
};

/** The visit steps staff or the doctor can take next. Cancel and reschedule are separate actions. */
export const NEXT_STEPS: Partial<Record<BookingStatus, { to: BookingStatus; label: string }[]>> = {
  confirmed: [
    { to: 'arrived', label: 'Mark arrived' },
    { to: 'no_show', label: 'No-show' },
  ],
  arrived: [
    { to: 'in_session', label: 'Start visit' },
    { to: 'no_show', label: 'No-show' },
  ],
  in_session: [{ to: 'completed', label: 'Complete visit' }],
};
