import { useEffect, useState, type FormEvent } from 'react';
import { bookingsApi, getApiErrorMessage } from 'api';
import { publicApi } from 'api/public';
import type { BookingRow } from 'types';
import { Alert, Button, Input, Modal } from 'shared/components';
import { formatDay, todayInTimezone } from '../../../lib/clinic-date';

interface BookingModalProps {
  booking: BookingRow;
  onClose: () => void;
  onDone: (message: string) => void;
}

export function CancelBookingModal({ booking, onClose, onDone }: BookingModalProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await bookingsApi.cancel(booking.id, reason.trim());
      onDone(`Booking ${booking.reference} cancelled. Its time is open again.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not cancel the booking'));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={`Cancel booking ${booking.reference}`}
      description={`${booking.patient?.fullName ?? 'Patient'} · ${formatDay(booking.bookingDate)} at ${booking.startTime}`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <Input
          label="Reason (optional)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={255}
          helperText="Shown on the booking record, not sent to the patient."
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Keep booking
          </Button>
          <Button type="submit" variant="destructive" size="sm" loading={busy}>
            Cancel booking
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface RescheduleProps extends BookingModalProps {
  slug: string;
  timezone: string;
}

/** Moves the booking to another open slot with the same doctor. The server rejects a taken slot. */
export function RescheduleBookingModal({ booking, slug, timezone, onClose, onDone }: RescheduleProps) {
  const doctorId = booking.doctor?.id ?? '';
  const today = todayInTimezone(timezone);
  const [date, setDate] = useState(booking.bookingDate < today ? today : booking.bookingDate);
  const [startTime, setStartTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep the day it was loaded for, so an older response never shows under a newer date.
  const [slotState, setSlotState] = useState<{ date: string; slots: string[]; error: string | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    publicApi
      .getSlots(slug, doctorId, date)
      .then((res) => {
        if (!cancelled) setSlotState({ date, slots: res.slots.map((s) => s.startTime), error: null });
      })
      .catch((err) => {
        if (!cancelled) {
          setSlotState({ date, slots: [], error: getApiErrorMessage(err, 'Could not load times for this day') });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug, doctorId, date]);

  const loadingSlots = slotState?.date !== date;
  const slots = slotState?.date === date ? slotState.slots : [];
  const slotError = slotState?.date === date ? slotState.error : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!startTime) return;
    setBusy(true);
    setError(null);
    try {
      const moved = await bookingsApi.reschedule(booking.id, date, startTime);
      onDone(`Moved to ${formatDay(date)} at ${startTime}. New reference ${moved.reference}.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not move the booking'));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={`Reschedule ${booking.reference}`}
      description={`${booking.patient?.fullName ?? 'Patient'} · ${booking.doctor?.fullName ?? 'Doctor'}. The old time is released when the move is saved.`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <Input
          label="New date"
          type="date"
          min={today}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setStartTime('');
          }}
          required
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="reschedule-time" className="text-[13px] font-medium text-ink">
            New time
          </label>
          <select
            id="reschedule-time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            disabled={loadingSlots || slots.length === 0}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none disabled:opacity-60"
          >
            <option value="">
              {loadingSlots ? 'Loading times...' : slots.length ? 'Choose a time' : 'No open times on this day'}
            </option>
            {slots.map((time) => (
              <option key={time} value={time}>
                {time}
              </option>
            ))}
          </select>
          {slotError && <p className="text-[13px] text-danger">{slotError}</p>}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button type="submit" size="sm" loading={busy} disabled={!startTime}>
            Move booking
          </Button>
        </div>
      </form>
    </Modal>
  );
}
