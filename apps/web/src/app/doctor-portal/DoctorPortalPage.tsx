import { useEffect, useState } from 'react';
import { LogIn, LogOut, MapPin } from 'lucide-react';
import { doctorPortalApi, getApiErrorMessage, type GeoPoint } from 'api';
import { useAuth } from 'context/AuthContext';
import type { AttendanceDay, BookingRow } from 'types';
import { Alert, Badge, Button, Card } from 'shared/components';
import { formatClockIn, formatDay, todayInTimezone } from '../../lib/clinic-date';
import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE, NEXT_STEPS } from '../../lib/booking-status';

type Feedback = { type: 'success' | 'danger'; message: string } | null;

/** Raised when the browser cannot give a location. Shown as-is, not as a server error. */
class LocationError extends Error {}

/**
 * Asks the browser for the current position once. Check-in is verified on the server too, so this
 * only has to supply the coordinates.
 */
function currentPosition(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new LocationError('This browser cannot share a location, so you cannot check in from it.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new LocationError(
              'Location permission is blocked. Allow location for this site in your browser settings, then try again.',
            ),
          );
        } else if (err.code === err.TIMEOUT) {
          reject(new LocationError('Could not get your location in time. Try again, ideally near a window.'));
        } else {
          reject(new LocationError('Your location is not available right now. Try again.'));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof LocationError ? err.message : getApiErrorMessage(err, fallback);
}

export function DoctorPortalPage() {
  const { user, logout } = useAuth();
  const timezone = user?.clinic?.timezone ?? undefined;
  const [today] = useState(() => todayInTimezone(timezone));

  const [attendance, setAttendance] = useState<AttendanceDay | null>(null);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([doctorPortalApi.history(today, today), doctorPortalApi.bookings(today)])
      .then(([history, list]) => {
        if (cancelled) return;
        setAttendance(history.items[0] ?? null);
        setBookings(list.items);
        setLoadError(null);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(getApiErrorMessage(err, 'Could not load your day'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [today, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  const checkIn = async () => {
    setBusy('check-in');
    setFeedback(null);
    try {
      const point = await currentPosition();
      const day = await doctorPortalApi.checkIn(point);
      setAttendance(day);
      setFeedback({
        type: 'success',
        message: `Checked in at ${formatClockIn(day.checkInAt, timezone)}${
          day.checkInDistanceMeters !== null ? `, ${day.checkInDistanceMeters} m from the clinic` : ''
        }.`,
      });
    } catch (err) {
      setFeedback({ type: 'danger', message: messageOf(err, 'Check-in failed') });
    } finally {
      setBusy(null);
    }
  };

  const checkOut = async () => {
    setBusy('check-out');
    setFeedback(null);
    try {
      const point = await currentPosition();
      const day = await doctorPortalApi.checkOut(point);
      setAttendance(day);
      setFeedback({ type: 'success', message: `Checked out at ${formatClockIn(day.checkOutAt, timezone)}. Have a good evening.` });
    } catch (err) {
      setFeedback({ type: 'danger', message: messageOf(err, 'Check-out failed') });
    } finally {
      setBusy(null);
    }
  };

  const progress = async (booking: BookingRow, to: BookingRow['status']) => {
    setBusy(booking.id);
    setFeedback(null);
    try {
      await doctorPortalApi.progressBooking(booking.id, to);
      setFeedback({
        type: 'success',
        message: `${booking.patient?.fullName ?? 'Patient'}: ${BOOKING_STATUS_LABEL[to].toLowerCase()}.`,
      });
      reload();
    } catch (err) {
      setFeedback({ type: 'danger', message: getApiErrorMessage(err, 'Could not update the visit') });
    } finally {
      setBusy(null);
    }
  };

  const checkedIn = Boolean(attendance?.checkInAt);
  const checkedOut = Boolean(attendance?.checkOutAt);

  return (
    <div className="min-h-screen bg-bg">
      <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-5 lg:px-8">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-ink">{user?.fullName}</p>
          <p className="truncate text-[12px] text-ink-muted">{user?.clinic?.name ?? 'Doctor Portal'}</p>
        </div>
        <Button variant="ghost" size="sm" leftIcon={<LogOut size={15} />} onClick={() => void logout()}>
          Sign out
        </Button>
      </header>

      <main className="mx-auto w-full max-w-[880px] space-y-6 px-5 py-7 lg:px-8">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Today</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">{formatDay(today)}</p>
        </div>

        {feedback && <Alert tone={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.message}</Alert>}
        {loadError && <Alert tone="danger">{loadError}</Alert>}

        <Card className="p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-[16px] font-semibold text-ink">Shift check-in</h2>
              <p className="mt-1 text-[13px] text-ink-secondary">
                Your browser will ask for your location. You must be at the clinic to check in or out.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                leftIcon={<LogIn size={14} />}
                loading={busy === 'check-in'}
                disabled={loading || checkedIn || busy !== null}
                onClick={() => void checkIn()}
              >
                Check in
              </Button>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<MapPin size={14} />}
                loading={busy === 'check-out'}
                disabled={loading || !checkedIn || checkedOut || busy !== null}
                onClick={() => void checkOut()}
              >
                Check out
              </Button>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-border pt-5 text-[14px] sm:grid-cols-3">
            <div>
              <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">Status</dt>
              <dd className="mt-1">
                {attendance?.status ? (
                  <Badge tone={attendance.status === 'present' ? 'success' : attendance.status === 'late' ? 'warning' : 'danger'}>
                    {attendance.status === 'present' ? 'Present' : attendance.status === 'late' ? 'Late' : 'Absent'}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Not checked in</Badge>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">Checked in</dt>
              <dd className="mt-1 text-ink">{formatClockIn(attendance?.checkInAt ?? null, timezone)}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">Checked out</dt>
              <dd className="mt-1 text-ink">{formatClockIn(attendance?.checkOutAt ?? null, timezone)}</dd>
            </div>
          </dl>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-[16px] font-semibold text-ink">My appointments today</h2>
            <p className="text-[13px] text-ink-secondary">
              {bookings.length} {bookings.length === 1 ? 'appointment' : 'appointments'}
            </p>
          </div>

          {loading && <p className="px-5 py-10 text-center text-[13px] text-ink-muted">Loading your day...</p>}
          {!loading && !loadError && bookings.length === 0 && (
            <p className="px-5 py-10 text-center text-[13px] text-ink-muted">No appointments booked for today.</p>
          )}

          <ul className="divide-y divide-border">
            {bookings.map((b) => {
              const steps = NEXT_STEPS[b.status] ?? [];
              return (
                <li key={b.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-ink">
                      {b.startTime}–{b.endTime} · {b.patient?.fullName ?? 'Patient'}
                    </p>
                    <p className="text-[12px] text-ink-muted">
                      {b.patient?.phone} · {b.reference}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={BOOKING_STATUS_TONE[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge>
                    {steps.map((step) => (
                      <Button
                        key={step.to}
                        variant={step.to === 'no_show' ? 'ghost' : 'outline'}
                        size="sm"
                        loading={busy === b.id}
                        disabled={busy !== null && busy !== b.id}
                        onClick={() => void progress(b, step.to)}
                      >
                        {step.label}
                      </Button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </main>
    </div>
  );
}
