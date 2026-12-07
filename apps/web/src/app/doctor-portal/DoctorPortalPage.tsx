import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { doctorPortalApi, getApiErrorMessage, type GeoPoint } from 'api';
import { useAuth } from 'context/AuthContext';
import type { AttendanceDay, BookingRow, BookingStatus } from 'types';
import { Alert, Badge, Button, Card, EmptyState, MediSlotLogo } from 'shared/components';
import { formatClockIn, formatDay, todayInTimezone } from '../../lib/clinic-date';
import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE, NEXT_STEPS } from '../../lib/booking-status';
import { UpcomingTab } from './UpcomingTab';
import { AttendanceHistoryTab } from './AttendanceHistoryTab';
import { DoctorSettingsTab } from './DoctorSettingsTab';

type Feedback = { type: 'success' | 'danger'; message: string } | null;
type TabId = 'today' | 'upcoming' | 'attendance' | 'settings';
type StatusFilter = 'all' | 'confirmed' | 'arrived' | 'in_session' | 'completed';

/** Raised when the browser cannot give a location. Shown as-is, not as a server error. */
class LocationError extends Error {}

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

const STATUS_FILTERS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'arrived', label: 'Arrived' },
  { id: 'in_session', label: 'In session' },
  { id: 'completed', label: 'Completed' },
];

export function DoctorPortalPage() {
  const { user, logout } = useAuth();
  const timezone = user?.clinic?.timezone ?? undefined;
  const [today] = useState(() => todayInTimezone(timezone));

  const [tab, setTab] = useState<TabId>('today');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [attendance, setAttendance] = useState<AttendanceDay | null>(null);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Today queue filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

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
      setFeedback({
        type: 'success',
        message: `Checked out at ${formatClockIn(day.checkOutAt, timezone)}. Have a good evening.`,
      });
    } catch (err) {
      setFeedback({ type: 'danger', message: messageOf(err, 'Check-out failed') });
    } finally {
      setBusy(null);
    }
  };

  const progress = async (booking: BookingRow, to: BookingStatus) => {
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

  const kpis = useMemo(() => {
    const active = bookings.filter((b) => b.status !== 'cancelled');
    return {
      total: active.length,
      waiting: active.filter((b) => b.status === 'confirmed' || b.status === 'arrived').length,
      completed: active.filter((b) => b.status === 'completed').length,
    };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (b.patient?.fullName ?? '').toLowerCase().includes(q) ||
        (b.patient?.phone ?? '').toLowerCase().includes(q) ||
        b.reference.toLowerCase().includes(q)
      );
    });
  }, [bookings, search, statusFilter]);

  const navItems = [
    { id: 'today' as const, label: 'Today', icon: Clock },
    { id: 'upcoming' as const, label: 'Upcoming', icon: CalendarDays },
    { id: 'attendance' as const, label: 'Attendance history', icon: CalendarCheck2 },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <MediSlotLogo />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-[7px] p-1 text-ink-muted hover:bg-bg lg:hidden"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      {/* Doctor workspace card */}
      <div className="border-b border-border px-4 py-3.5">
        <div className="rounded-[8px] border border-border bg-surface-subtle px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Doctor Portal
            </p>
            {checkedOut ? (
              <Badge tone="neutral">Done</Badge>
            ) : checkedIn ? (
              <Badge tone="success">On shift</Badge>
            ) : (
              <Badge tone="warning">Off shift</Badge>
            )}
          </div>
          <p className="mt-1 truncate text-[14px] font-semibold text-ink">
            {user?.clinic?.name ?? 'Clinic workspace'}
          </p>
          {timezone && <p className="mt-0.5 truncate text-[12px] text-ink-muted">{timezone}</p>}
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="Doctor portal navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setMobileOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-[7px] px-3 py-2 text-left text-[13px] font-medium transition ${
                active
                  ? 'bg-primary-light text-primary'
                  : 'text-ink-secondary hover:bg-bg hover:text-ink'
              }`}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Doctor profile & sign out */}
      <div className="border-t border-border p-4">
        <p className="truncate text-[13px] font-semibold text-ink">{user?.fullName}</p>
        <p className="truncate text-[12px] text-ink-muted">{user?.email}</p>
        <Button
          variant="ghost"
          size="sm"
          className="mt-3 w-full justify-start"
          leftIcon={<LogOut size={15} />}
          onClick={() => void logout()}
        >
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/40"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-surface shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex h-14 items-center justify-between border-b border-border bg-surface px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-[7px] p-1.5 text-ink-secondary hover:bg-bg"
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>
          <MediSlotLogo />
          <div className="w-8" />
        </header>

        <main className="mx-auto w-full max-w-[1040px] flex-1 space-y-6 px-5 py-7 lg:px-8">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">
              {tab === 'today'
                ? 'Today'
                : tab === 'upcoming'
                  ? 'Upcoming schedule'
                  : tab === 'attendance'
                    ? 'Attendance history'
                    : 'Settings'}
            </h1>
            <p className="mt-1 text-[14px] text-ink-secondary">
              {formatDay(today)}
              {timezone ? ` · ${timezone}` : ''}
            </p>
          </div>

        {tab === 'today' && (
          <>
            {feedback && (
              <Alert tone={feedback.type === 'success' ? 'success' : 'danger'}>
                {feedback.message}
              </Alert>
            )}
            {loadError && <Alert tone="danger">{loadError}</Alert>}

            {/* KPI summary strip */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Card className="p-4">
                <div className="flex items-center justify-between text-ink-muted">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                    Today&apos;s visits
                  </span>
                  <CalendarDays size={15} />
                </div>
                <p className="mt-2 text-[26px] font-semibold tracking-[-0.02em] text-ink">
                  {kpis.total}
                </p>
                <p className="mt-0.5 text-[12px] text-ink-muted">Scheduled today</p>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between text-ink-muted">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                    Waiting / Arrived
                  </span>
                  <Users size={15} />
                </div>
                <p className="mt-2 text-[26px] font-semibold tracking-[-0.02em] text-ink">
                  {kpis.waiting}
                </p>
                <p className="mt-0.5 text-[12px] text-ink-muted">Ready to see</p>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between text-ink-muted">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                    Completed
                  </span>
                  <CheckCircle2 size={15} />
                </div>
                <p className="mt-2 text-[26px] font-semibold tracking-[-0.02em] text-ink">
                  {kpis.completed}
                </p>
                <p className="mt-0.5 text-[12px] text-ink-muted">Finished visits</p>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between text-ink-muted">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                    Shift status
                  </span>
                  <MapPin size={15} />
                </div>
                <div className="mt-2">
                  {attendance?.status ? (
                    <Badge
                      tone={
                        attendance.status === 'present'
                          ? 'success'
                          : attendance.status === 'late'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {attendance.status === 'present'
                        ? 'Present'
                        : attendance.status === 'late'
                          ? 'Late'
                          : 'Absent'}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Not checked in</Badge>
                  )}
                </div>
                <p className="mt-1.5 text-[12px] text-ink-muted">
                  {attendance?.checkInAt
                    ? `In at ${formatClockIn(attendance.checkInAt, timezone)}`
                    : 'Check in at clinic'}
                </p>
              </Card>
            </div>

            {/* Geolocation shift check-in card */}
            <Card className="p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[16px] font-semibold text-ink">Shift check-in</h2>
                    {attendance?.geofenceVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-bg px-2.5 py-0.5 text-[11px] font-medium text-success">
                        <ShieldCheck size={12} />
                        Geofence verified
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[13px] text-ink-secondary">
                    Your browser will request your location once to verify you are within the clinic
                    attendance radius.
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
                  <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                    Checked in
                  </dt>
                  <dd className="mt-1 text-ink">
                    {formatClockIn(attendance?.checkInAt ?? null, timezone)}
                    {attendance?.checkInDistanceMeters !== null &&
                      attendance?.checkInDistanceMeters !== undefined && (
                        <span className="ml-1.5 text-[12px] text-ink-muted">
                          ({attendance.checkInDistanceMeters} m)
                        </span>
                      )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                    Checked out
                  </dt>
                  <dd className="mt-1 text-ink">
                    {formatClockIn(attendance?.checkOutAt ?? null, timezone)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                    Verification
                  </dt>
                  <dd className="mt-1 text-ink-secondary">
                    {attendance?.isManualOverride
                      ? 'Manual override'
                      : attendance?.geofenceVerified
                        ? 'Location verified'
                        : 'Pending check-in'}
                  </dd>
                </div>
              </dl>
            </Card>

            {/* Today's appointments queue */}
            <Card className="overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-[16px] font-semibold text-ink">My appointments today</h2>
                  <p className="text-[13px] text-ink-secondary">
                    {filteredBookings.length} of {bookings.length}{' '}
                    {bookings.length === 1 ? 'appointment' : 'appointments'}
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    type="search"
                    aria-label="Search today's appointments"
                    placeholder="Search patient or reference..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-9 w-full rounded-[7px] border border-border bg-surface pl-8 pr-3 text-[13px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 border-b border-border bg-surface-subtle px-5 py-2.5">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`rounded-full px-3 py-1 text-[12px] font-medium transition ${
                      statusFilter === f.id
                        ? 'bg-primary text-white'
                        : 'bg-surface text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {loading && (
                <p className="px-5 py-10 text-center text-[13px] text-ink-muted">
                  Loading your day...
                </p>
              )}

              {!loading && !loadError && filteredBookings.length === 0 && (
                <div className="p-8">
                  <EmptyState
                    icon={<CalendarDays size={22} />}
                    title={
                      bookings.length === 0
                        ? 'No appointments booked for today'
                        : 'No matching appointments'
                    }
                  >
                    {bookings.length === 0
                      ? 'Check the Upcoming tab to preview your scheduled visits for the next 14 days.'
                      : 'Try clearing the search or status filter.'}
                  </EmptyState>
                </div>
              )}

              <ul className="divide-y divide-border">
                {filteredBookings.map((b) => {
                  const steps = NEXT_STEPS[b.status] ?? [];
                  return (
                    <li
                      key={b.id}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary">
                            <Clock size={13} />
                            {b.startTime}–{b.endTime}
                          </span>
                          <span className="text-[14px] font-semibold text-ink">
                            {b.patient?.fullName ?? 'Patient'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[12px] text-ink-muted">
                          {b.patient?.phone ? `${b.patient.phone} · ` : ''}
                          {b.reference}
                        </p>
                        {b.visitNotes && (
                          <p className="mt-1 text-[12px] text-ink-secondary">
                            Note: {b.visitNotes}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={BOOKING_STATUS_TONE[b.status]}>
                          {BOOKING_STATUS_LABEL[b.status]}
                        </Badge>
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
          </>
        )}

        {tab === 'upcoming' && <UpcomingTab today={today} />}

        {tab === 'attendance' && <AttendanceHistoryTab today={today} timezone={timezone} />}

        {tab === 'settings' && <DoctorSettingsTab />}
        </main>
      </div>
    </div>
  );
}
