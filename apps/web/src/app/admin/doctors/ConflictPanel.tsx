import { AlertTriangle } from 'lucide-react';
import type { ConflictingBooking } from 'types';
import { Button } from 'shared/components';
import { describeBookingStatus, formatDateLabel } from './schedule-utils';

/**
 * Shown when a change would affect existing bookings. Bookings are listed so the admin can
 * decide what to do. Nothing is cancelled automatically: confirming only saves the change.
 */
export function ConflictPanel({
  title,
  bookings,
  confirming,
  onKeepEditing,
  onConfirm,
}: {
  title: string;
  bookings: ConflictingBooking[];
  confirming: boolean;
  onKeepEditing: () => void;
  onConfirm: () => void;
}) {
  return (
    <div role="alert" className="rounded-[10px] border border-warning/30 bg-warning-bg p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle size={20} className="mt-0.5 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <p className="mt-1 text-[13px] text-ink-secondary">
            These confirmed appointments are affected. Saving will keep them as booked; they are not
            cancelled. Contact the patients to reschedule before the appointment date.
          </p>

          <ul className="mt-4 divide-y divide-warning/20 rounded-[7px] border border-warning/20 bg-surface">
            {bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-[13px]">
                <span className="font-medium text-ink">
                  {formatDateLabel(b.bookingDate)} · {b.startTime}–{b.endTime}
                </span>
                <span className="text-ink-secondary">
                  {b.patientName ?? 'Patient'}
                  {b.patientPhone ? ` · ${b.patientPhone}` : ''}
                </span>
                <span className="text-[12px] text-ink-muted">
                  {b.bookingReference} · {describeBookingStatus(b.status)}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onKeepEditing} disabled={confirming}>
              Keep editing
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={onConfirm} loading={confirming}>
              Save and keep these bookings
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
