import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Download, Search, XCircle } from 'lucide-react';
import type { PublicClinicInfo, PublicSlot } from '@medislot/shared';
import { getApiErrorMessage } from '../../api';
import { publicApi, type PublicBookingByReference } from '../../api/public';
import { Alert, Button, Input } from '../../shared/components';
import { downloadBookingSlipPdf } from '../../lib/pdf';
import { formatDateLong } from './booking-utils';

const STATUS_LABELS: Record<string, string> = {
  confirmed: 'Confirmed',
  arrived: 'Checked in',
  in_session: 'In session',
  completed: 'Completed',
  no_show: 'Missed',
  cancelled: 'Cancelled',
};

interface ManageByReferencePanelProps {
  slug: string;
  info: PublicClinicInfo;
  initialReference?: string;
}

export function ManageByReferencePanel({
  slug,
  info,
  initialReference = '',
}: ManageByReferencePanelProps) {
  const [referenceInput, setReferenceInput] = useState(initialReference);
  const [searching, setSearching] = useState(() => Boolean(initialReference.trim()));
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [booking, setBooking] = useState<PublicBookingByReference | null>(null);

  // Cancel UI state
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Reschedule UI state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  const [rescheduling, setRescheduling] = useState(false);

  useEffect(() => {
    if (!initialReference.trim()) return;
    let cancelled = false;
    publicApi
      .getBookingByReference(slug, initialReference)
      .then((res) => {
        if (!cancelled) {
          setBooking(res);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setBooking(null);
          setError(getApiErrorMessage(err, 'No booking found with that reference.'));
        }
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, initialReference]);

  // Fetch live slots whenever the patient picks a new date while rescheduling.
  useEffect(() => {
    if (!rescheduleOpen || !newDate || !booking?.doctor) return;
    let cancelled = false;
    publicApi
      .getSlots(slug, booking.doctor.id, newDate)
      .then((res) => {
        if (!cancelled) setSlots(res.slots);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, rescheduleOpen, newDate, booking?.doctor]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const ref = referenceInput.trim().toUpperCase();
    if (!ref) {
      setError('Enter your booking reference (for example MS-2026-ABCDE).');
      return;
    }
    setSearching(true);
    setError(null);
    setFeedback(null);
    setCancelOpen(false);
    setRescheduleOpen(false);
    try {
      const res = await publicApi.getBookingByReference(slug, ref);
      setBooking(res);
    } catch (err) {
      setBooking(null);
      setError(getApiErrorMessage(err, 'No booking found with that reference.'));
    } finally {
      setSearching(false);
    }
  };

  const handleCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    setCancelling(true);
    setError(null);
    try {
      const updated = await publicApi.cancelBookingByReference(
        slug,
        booking.reference,
        cancelReason.trim() || undefined,
      );
      setBooking(updated);
      setCancelOpen(false);
      setCancelReason('');
      setFeedback('Your booking has been cancelled and the time slot has been released.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not cancel this booking.'));
    } finally {
      setCancelling(false);
    }
  };

  const handleReschedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!booking || !newDate || !selectedStart) return;
    setRescheduling(true);
    setError(null);
    try {
      const updated = await publicApi.rescheduleBookingByReference(
        slug,
        booking.reference,
        newDate,
        selectedStart,
      );
      setBooking(updated);
      setReferenceInput(updated.reference);
      setRescheduleOpen(false);
      setNewDate('');
      setSlots([]);
      setSelectedStart(null);
      setFeedback(`Appointment rescheduled. Your new reference is ${updated.reference}.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not reschedule this booking.'));
    } finally {
      setRescheduling(false);
    }
  };

  const canModify = booking?.status === 'confirmed';

  return (
    <section aria-labelledby="manage-ref-title" className="flex flex-col gap-5">
      <div>
        <h2 id="manage-ref-title" className="text-[20px] font-semibold text-ink">
          Manage your booking
        </h2>
        <p className="mt-1 text-[14px] text-ink-secondary">
          Enter the booking reference from your confirmation slip to view details, reschedule, or cancel.
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Input
            label="Booking reference"
            placeholder="e.g. MS-2026-ABCDE"
            value={referenceInput}
            onChange={(e) => setReferenceInput(e.target.value.toUpperCase())}
            required
          />
        </div>
        <Button type="submit" size="lg" loading={searching} leftIcon={<Search size={15} />}>
          Find booking
        </Button>
      </form>

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      {booking && (
        <div className="flex flex-col gap-4 rounded-[12px] border border-border bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium uppercase tracking-wide text-ink-muted">
                Reference
              </p>
              <p className="mt-0.5 text-[18px] font-semibold tabular-nums tracking-wider text-primary">
                {booking.reference}
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[12px] font-medium ${
                booking.status === 'cancelled'
                  ? 'bg-bg text-ink-muted'
                  : 'bg-primary-light text-primary'
              }`}
            >
              {STATUS_LABELS[booking.status] ?? booking.status}
            </span>
          </div>

          <dl className="divide-y divide-border border-y border-border text-[14px]">
            {booking.doctor && (
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-muted">Doctor</dt>
                <dd className="text-right font-medium text-ink">
                  {booking.doctor.fullName} · {booking.doctor.specialty}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-ink-muted">Date &amp; time</dt>
              <dd className="text-right font-medium text-ink">
                {formatDateLong(booking.date)}, {booking.startTime} – {booking.endTime}
              </dd>
            </div>
            {booking.patient && (
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-muted">Patient</dt>
                <dd className="text-right font-medium text-ink">{booking.patient.fullName}</dd>
              </div>
            )}
            {booking.cancellationReason && (
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-muted">Cancellation reason</dt>
                <dd className="text-right text-ink-secondary">{booking.cancellationReason}</dd>
              </div>
            )}
          </dl>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              leftIcon={<Download size={14} />}
              onClick={() =>
                downloadBookingSlipPdf({
                  reference: booking.reference,
                  clinicName: info.name,
                  clinicAddress: info.address,
                  clinicPhone: info.phone,
                  doctorName: booking.doctor?.fullName ?? 'Doctor',
                  doctorSpecialty: booking.doctor?.specialty,
                  date: booking.date,
                  startTime: booking.startTime,
                  endTime: booking.endTime,
                  timezone: booking.timezone,
                  status: booking.status,
                  patientName: booking.patient?.fullName ?? null,
                  visitNotes: booking.visitNotes,
                })
              }
            >
              Download PDF slip
            </Button>

            {canModify && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  leftIcon={<CalendarClock size={14} />}
                  onClick={() => {
                    setRescheduleOpen((v) => !v);
                    setCancelOpen(false);
                    setError(null);
                  }}
                >
                  Reschedule
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  leftIcon={<XCircle size={14} />}
                  onClick={() => {
                    setCancelOpen((v) => !v);
                    setRescheduleOpen(false);
                    setError(null);
                  }}
                >
                  Cancel booking
                </Button>
              </>
            )}
          </div>

          {rescheduleOpen && canModify && (
            <form
              onSubmit={handleReschedule}
              className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface-subtle p-4"
            >
              <h3 className="text-[14px] font-semibold text-ink">Choose a new date &amp; time</h3>
              <Input
                label="New date"
                type="date"
                value={newDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => {
                  setNewDate(e.target.value);
                  setSelectedStart(null);
                  setLoadingSlots(Boolean(e.target.value));
                }}
                required
              />

              {newDate && (
                <div>
                  <p className="mb-2 text-[13px] font-medium text-ink">Available time slots</p>
                  {loadingSlots ? (
                    <p className="text-[13px] text-ink-muted">Loading available slots...</p>
                  ) : slots.length === 0 ? (
                    <p className="text-[13px] text-ink-muted">
                      No open slots on this date. Try another day.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {slots.map((s) => {
                        const active = selectedStart === s.startTime;
                        return (
                          <button
                            key={s.startTime}
                            type="button"
                            onClick={() => setSelectedStart(s.startTime)}
                            className={`rounded-[7px] border px-2.5 py-2 text-[13px] font-medium transition ${
                              active
                                ? 'border-primary bg-primary text-white'
                                : 'border-border bg-surface text-ink hover:border-primary/50'
                            }`}
                          >
                            {s.startTime}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  loading={rescheduling}
                  disabled={!newDate || !selectedStart}
                >
                  Confirm reschedule
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRescheduleOpen(false)}
                >
                  Close
                </Button>
              </div>
            </form>
          )}

          {cancelOpen && canModify && (
            <form
              onSubmit={handleCancel}
              className="flex flex-col gap-3 rounded-[10px] border border-danger/30 bg-danger-bg/40 p-4"
            >
              <h3 className="text-[14px] font-semibold text-ink">Cancel this appointment?</h3>
              <Input
                label="Reason (optional)"
                placeholder="e.g. Schedule conflict"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <Button type="submit" loading={cancelling}>
                  Confirm cancellation
                </Button>
                <Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>
                  Keep booking
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
