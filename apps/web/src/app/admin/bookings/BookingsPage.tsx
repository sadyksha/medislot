import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Search, XCircle } from 'lucide-react';
import { bookingsApi, doctorsApi, getApiErrorMessage, type BookingListFilters } from 'api';
import { useAuth } from 'context/AuthContext';
import type { BookingListResponse, BookingRow, BookingStatus, DoctorProfile } from 'types';
import { Alert, Badge, Button, Card } from 'shared/components';
import { formatDay, todayInTimezone } from '../../../lib/clinic-date';
import {
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  NEXT_STEPS,
} from '../../../lib/booking-status';
import { CancelBookingModal, RescheduleBookingModal } from './BookingModals';

const PAGE_SIZE = 20;
const STATUS_FILTERS: BookingStatus[] = [
  'confirmed',
  'arrived',
  'in_session',
  'completed',
  'no_show',
  'cancelled',
];

type Feedback = { type: 'success' | 'danger'; message: string } | null;

export function BookingsPage() {
  const { user } = useAuth();
  const slug = user?.clinic?.slug ?? '';

  const [date, setDate] = useState(() => todayInTimezone(user?.clinic?.timezone));
  const [doctorId, setDoctorId] = useState('');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [data, setData] = useState<BookingListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<BookingRow | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<BookingRow | null>(null);

  useEffect(() => {
    doctorsApi.list({ status: 'all' }).then(setDoctors).catch(() => setDoctors([]));
  }, []);

  // Debounce the search box so each keystroke does not call the API.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const filters: BookingListFilters = {
      date,
      doctorId: doctorId || undefined,
      status: status || undefined,
      q: q || undefined,
      page,
      pageSize: PAGE_SIZE,
    };
    try {
      setData(await bookingsApi.list(filters));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load appointments'));
    } finally {
      setLoading(false);
    }
  }, [date, doctorId, status, q, page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  const progress = async (booking: BookingRow, to: BookingStatus) => {
    setBusyId(booking.id);
    setFeedback(null);
    try {
      await bookingsApi.updateStatus(booking.id, to);
      setFeedback({
        type: 'success',
        message: `${booking.patient?.fullName ?? 'Patient'} is now ${BOOKING_STATUS_LABEL[to].toLowerCase()}.`,
      });
      reload();
    } catch (err) {
      setFeedback({ type: 'danger', message: getApiErrorMessage(err, 'Could not update the booking') });
    } finally {
      setBusyId(null);
    }
  };

  const total = data?.total ?? 0;
  const firstRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, total);
  const hasNext = page * PAGE_SIZE < total;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Appointments</h1>
        <p className="mt-1 text-[14px] text-ink-secondary">
          {formatDay(date)} · {total} {total === 1 ? 'booking' : 'bookings'}. Progress visits, or cancel and move
          confirmed bookings.
        </p>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[170px_1fr_180px_1.2fr]">
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(1);
            }}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
          />
          <select
            aria-label="Filter by doctor"
            value={doctorId}
            onChange={(e) => {
              setDoctorId(e.target.value);
              setPage(1);
            }}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
          >
            <option value="">All doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
                {d.isActive ? '' : ' (inactive)'}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as BookingStatus | '');
              setPage(1);
            }}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
          >
            <option value="">All statuses</option>
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {BOOKING_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              aria-label="Search bookings"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Patient name, phone, or reference"
              className="h-[38px] w-full rounded-[7px] border border-border-strong bg-surface pl-9 pr-3 text-[14px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </div>
      </Card>

      {feedback && <Alert tone={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.message}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[14px]">
            <thead className="border-b border-border bg-surface-subtle text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Doctor</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                    Loading appointments...
                  </td>
                </tr>
              )}
              {data && data.items.length === 0 && !loading && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                    No appointments match these filters.
                  </td>
                </tr>
              )}
              {data?.items.map((b) => {
                const steps = NEXT_STEPS[b.status] ?? [];
                const canChange = b.status === 'confirmed';
                const busy = busyId === b.id;
                return (
                  <tr key={b.id} className="border-b border-border last:border-0 hover:bg-surface-subtle/60">
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">
                      {b.startTime}–{b.endTime}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{b.patient?.fullName ?? '—'}</p>
                      <p className="text-[12px] text-ink-muted">{b.patient?.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">{b.doctor?.fullName ?? '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] text-ink-secondary">
                      {b.reference}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={BOOKING_STATUS_TONE[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge>
                      {b.rescheduledFromId && <p className="mt-1 text-[12px] text-ink-muted">Moved</p>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        {steps.map((step) => (
                          <Button
                            key={step.to}
                            variant={step.to === 'no_show' ? 'ghost' : 'outline'}
                            size="sm"
                            loading={busy}
                            onClick={() => void progress(b, step.to)}
                          >
                            {step.label}
                          </Button>
                        ))}
                        {canChange && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<CalendarClock size={14} />}
                              onClick={() => setRescheduleTarget(b)}
                            >
                              Reschedule
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<XCircle size={14} />}
                              onClick={() => setCancelTarget(b)}
                            >
                              Cancel
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-ink-secondary sm:flex-row">
          <span>
            {total === 0 ? 'No bookings' : `Showing ${firstRow}–${lastRow} of ${total}`}
            {data?.timezone ? ` · ${data.timezone}` : ''}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={!hasNext || loading} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      </Card>

      {cancelTarget && (
        <CancelBookingModal
          booking={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onDone={(message) => {
            setCancelTarget(null);
            setFeedback({ type: 'success', message });
            reload();
          }}
        />
      )}
      {rescheduleTarget && (
        <RescheduleBookingModal
          booking={rescheduleTarget}
          slug={slug}
          timezone={data?.timezone ?? user?.clinic?.timezone ?? ''}
          onClose={() => setRescheduleTarget(null)}
          onDone={(message) => {
            setRescheduleTarget(null);
            setFeedback({ type: 'success', message });
            reload();
          }}
        />
      )}
    </div>
  );
}
