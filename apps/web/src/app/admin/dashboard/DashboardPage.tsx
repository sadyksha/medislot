import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Receipt,
  Stethoscope,
  TrendingUp,
} from 'lucide-react';
import { dashboardApi, getApiErrorMessage, type DashboardOverview } from 'api';
import { formatAmount } from 'app/admin/billing/format';
import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE } from '../../../lib/booking-status';
import { Alert, Badge, Button, Card, EmptyState } from 'shared/components';

function shortDayLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dashboardApi
      .getOverview()
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(getApiErrorMessage(err, 'Failed to load clinic dashboard.'));
      })
      .finally(() => setLoading(false));
  }, []);

  const handleExport = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const from = data.weeklyTrend[0]?.date;
      const to = data.date;
      const csv = await dashboardApi.exportCsv(from, to);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clinic-summary-${from ?? to}-to-${to}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not export summary CSV.'));
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-[13px] text-ink-muted">Loading clinic overview...</div>
    );
  }

  if (error && !data) {
    return <Alert tone="danger">{error}</Alert>;
  }

  if (!data) return null;

  const maxBookings = Math.max(1, ...data.weeklyTrend.map((d) => d.bookingsCount));
  const maxRevenue = Math.max(1, ...data.weeklyTrend.map((d) => d.revenue));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Clinic overview</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Daily activity, 7-day trends, and doctor workload for {data.date} ({data.timezone}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            loading={exporting}
            leftIcon={<Download size={15} />}
            onClick={handleExport}
          >
            Export 7-day CSV
          </Button>
          <Link to="/admin/calendar">
            <Button leftIcon={<CalendarDays size={15} />}>Open calendar</Button>
          </Link>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-[12px] font-medium uppercase tracking-[0.05em]">
              Today&apos;s appointments
            </span>
            <CalendarDays size={16} />
          </div>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-ink">
            {data.today.totalBookings}
          </p>
          <p className="mt-1 text-[12px] text-ink-secondary">
            {data.today.confirmed} confirmed · {data.today.completed} completed ·{' '}
            {data.today.cancelled} cancelled
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-[12px] font-medium uppercase tracking-[0.05em]">
              Today&apos;s earnings
            </span>
            <TrendingUp size={16} />
          </div>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-ink">
            {formatAmount(data.today.earningsPaid, data.currency)}
          </p>
          <p className="mt-1 text-[12px] text-ink-secondary">
            7-day total: {formatAmount(data.today.weeklyEarnings, data.currency)}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-[12px] font-medium uppercase tracking-[0.05em]">
              Unpaid invoices
            </span>
            <Receipt size={16} />
          </div>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-ink">
            {formatAmount(data.today.unpaidInvoicesAmount, data.currency)}
          </p>
          <p className="mt-1 text-[12px] text-ink-secondary">
            {data.today.unpaidInvoicesCount} open{' '}
            {data.today.unpaidInvoicesCount === 1 ? 'invoice' : 'invoices'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-[12px] font-medium uppercase tracking-[0.05em]">
              Active doctors
            </span>
            <Stethoscope size={16} />
          </div>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-ink">
            {data.doctorWorkload.length}
          </p>
          <p className="mt-1 text-[12px] text-ink-secondary">
            {data.today.inSession} in session · {data.today.arrived} arrived
          </p>
        </Card>
      </div>

      {/* Weekly bookings & revenue trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[16px] font-semibold text-ink">7-day booking trend</h2>
              <p className="mt-0.5 text-[13px] text-ink-secondary">
                Non-cancelled appointments per day
              </p>
            </div>
            <Link to="/admin/bookings" className="text-[13px] font-medium text-primary hover:underline">
              View all
            </Link>
          </div>

          <div className="mt-6 flex h-44 items-end gap-2">
            {data.weeklyTrend.map((day) => {
              const pct = Math.max(6, Math.round((day.bookingsCount / maxBookings) * 100));
              const isToday = day.date === data.date;
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-[11px] font-medium text-ink-secondary">
                    {day.bookingsCount}
                  </span>
                  <div className="flex h-28 w-full items-end">
                    <div
                      className={`w-full rounded-t-[5px] transition-all ${
                        isToday ? 'bg-primary' : 'bg-primary/35'
                      }`}
                      style={{ height: `${day.bookingsCount === 0 ? 4 : pct}%` }}
                      title={`${day.date}: ${day.bookingsCount} bookings (${day.completedCount} completed)`}
                    />
                  </div>
                  <span className="text-[11px] text-ink-muted">{shortDayLabel(day.date)}</span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[16px] font-semibold text-ink">7-day revenue trend</h2>
              <p className="mt-0.5 text-[13px] text-ink-secondary">
                Paid invoices collected per day ({data.currency})
              </p>
            </div>
            <Link to="/admin/earnings" className="text-[13px] font-medium text-primary hover:underline">
              Earnings report
            </Link>
          </div>

          <div className="mt-6 flex h-44 items-end gap-2">
            {data.weeklyTrend.map((day) => {
              const pct = Math.max(6, Math.round((day.revenue / maxRevenue) * 100));
              const isToday = day.date === data.date;
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-[11px] font-medium text-ink-secondary">
                    {day.revenue > 0 ? Math.round(day.revenue) : '0'}
                  </span>
                  <div className="flex h-28 w-full items-end">
                    <div
                      className={`w-full rounded-t-[5px] transition-all ${
                        isToday ? 'bg-success' : 'bg-success/35'
                      }`}
                      style={{ height: `${day.revenue === 0 ? 4 : pct}%` }}
                      title={`${day.date}: ${formatAmount(day.revenue, data.currency)}`}
                    />
                  </div>
                  <span className="text-[11px] text-ink-muted">{shortDayLabel(day.date)}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Doctor workload & Upcoming appointments */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[16px] font-semibold text-ink">Doctor workload</h2>
              <p className="mt-0.5 text-[13px] text-ink-secondary">
                Today&apos;s bookings and 7-day volume per doctor
              </p>
            </div>
            <Link to="/admin/doctors" className="text-[13px] font-medium text-primary hover:underline">
              Manage doctors
            </Link>
          </div>

          {data.doctorWorkload.length === 0 ? (
            <div className="mt-6">
              <EmptyState icon={<Stethoscope size={20} />} title="No active doctors">
                Add doctors to track daily workload and weekly earnings.
              </EmptyState>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {data.doctorWorkload.map((doc) => (
                <div key={doc.doctorId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link
                      to={`/admin/doctors/${doc.doctorId}`}
                      className="truncate text-[14px] font-medium text-ink hover:text-primary hover:underline"
                    >
                      {doc.fullName}
                    </Link>
                    <p className="truncate text-[12px] text-ink-muted">{doc.specialty}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-right text-[12px]">
                    <div>
                      <p className="font-semibold text-ink">{doc.todayBookings} today</p>
                      <p className="text-ink-muted">{doc.weeklyBookings} this week</p>
                    </div>
                    <div className="min-w-[78px]">
                      <p className="font-semibold text-ink">
                        {formatAmount(doc.weeklyRevenue, data.currency)}
                      </p>
                      <p className="text-ink-muted">7-day paid</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[16px] font-semibold text-ink">Upcoming appointments</h2>
              <p className="mt-0.5 text-[13px] text-ink-secondary">
                Next scheduled visits from {data.date} onwards
              </p>
            </div>
            <Link to="/admin/bookings" className="text-[13px] font-medium text-primary hover:underline">
              All bookings
            </Link>
          </div>

          {data.upcomingAppointments.length === 0 ? (
            <div className="mt-6">
              <EmptyState icon={<CheckCircle2 size={20} />} title="No upcoming appointments">
                New online and walk-in bookings will appear here.
              </EmptyState>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {data.upcomingAppointments.map((appt) => (
                <div key={appt.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-ink">
                      {appt.patientName}
                    </p>
                    <p className="truncate text-[12px] text-ink-muted">
                      {appt.doctorName} · {appt.bookingReference}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-ink-secondary">
                      <Clock size={12} />
                      {appt.bookingDate} {appt.startTime}
                    </span>
                    <Badge tone={BOOKING_STATUS_TONE[appt.status]}>
                      {BOOKING_STATUS_LABEL[appt.status]}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
