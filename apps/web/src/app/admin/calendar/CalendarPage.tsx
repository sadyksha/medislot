import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Clock, Phone, Plus, RefreshCw, Stethoscope, User } from 'lucide-react';
import { calendarApi, getApiErrorMessage } from 'api';
import { useAuth } from 'context/AuthContext';
import type { BookingStatus, CalendarRangeBooking, CalendarRangeResponse } from 'types';
import { Alert, Badge, Button, Card, Modal } from 'shared/components';
import { addDays, formatDay, todayInTimezone } from '../../../lib/clinic-date';
import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE } from '../../../lib/booking-status';
import {
  addMonths,
  formatHour,
  layoutDayBookings,
  parseMinutes,
  periodTitle,
  visibleRange,
  WEEKDAY_SHORT,
  type CalendarView,
} from './calendar-layout';
import { CreateBookingModal } from './CreateBookingModal';

const SUMMARY_ORDER: BookingStatus[] = ['confirmed', 'arrived', 'in_session', 'completed', 'no_show'];

const HOUR_HEIGHT = 72;
const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 19;

const EVENT_PILL_STYLE: Record<BookingStatus, string> = {
  confirmed: 'border-l-blue-500 bg-blue-50 text-blue-950 hover:bg-blue-100',
  arrived: 'border-l-amber-500 bg-amber-50 text-amber-950 hover:bg-amber-100',
  in_session: 'border-l-indigo-500 bg-indigo-50 text-indigo-950 hover:bg-indigo-100',
  completed: 'border-l-emerald-500 bg-emerald-50 text-emerald-950 hover:bg-emerald-100',
  no_show: 'border-l-rose-500 bg-rose-50 text-rose-950 hover:bg-rose-100',
  cancelled: 'border-l-slate-400 bg-slate-50 text-slate-600',
};

function currentMinutesInTimezone(timeZone?: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return h * 60 + m;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

/**
 * Standard booking-system Master Calendar with Month, Week, and Day views.
 * Scales cleanly for any number of doctors via a doctor filter and automatic overlap lanes.
 */
export function CalendarPage() {
  const { user } = useAuth();
  const timezone = user?.clinic?.timezone ?? undefined;
  const today = todayInTimezone(timezone);

  const [view, setView] = useState<CalendarView>('month');
  const [anchorDate, setAnchorDate] = useState(() => today);
  const [doctorId, setDoctorId] = useState<string>('');
  const [data, setData] = useState<CalendarRangeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CalendarRangeBooking | null>(null);
  const [createDate, setCreateDate] = useState<string | null>(null);
  const [nowMinutes, setNowMinutes] = useState(() => currentMinutesInTimezone(timezone));

  const range = useMemo(() => visibleRange(view, anchorDate), [view, anchorDate]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(
        await calendarApi.range({
          from: range.from,
          to: range.to,
          doctorId: doctorId || undefined,
        }),
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load calendar'));
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, doctorId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const interval = setInterval(() => {
      setNowMinutes(currentMinutesInTimezone(timezone));
    }, 60_000);
    return () => clearInterval(interval);
  }, [timezone]);

  const step = (direction: -1 | 1) => {
    if (view === 'month') setAnchorDate((d) => addMonths(d, direction));
    else if (view === 'week') setAnchorDate((d) => addDays(d, direction * 7));
    else setAnchorDate((d) => addDays(d, direction));
  };

  const openDay = (isoDate: string) => {
    setAnchorDate(isoDate);
    setView('day');
  };

  const bookingsByDate = useMemo(() => {
    const map = new Map<string, CalendarRangeBooking[]>();
    if (!data) return map;
    for (const b of data.bookings) {
      const list = map.get(b.date);
      if (list) list.push(b);
      else map.set(b.date, [b]);
    }
    return map;
  }, [data]);

  const bookedTotal = data
    ? SUMMARY_ORDER.reduce((sum, s) => sum + (data.counts[s] ?? 0), 0)
    : 0;

  return (
    <div className="space-y-4">
      {/* Header + Controls */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Master calendar</h1>
          <p className="mt-0.5 text-[14px] text-ink-secondary">
            {periodTitle(view, anchorDate, range.days)}
            {data ? ` · ${bookedTotal} ${bookedTotal === 1 ? 'booking' : 'bookings'}` : ''}
            {data?.timezone ? ` · ${data.timezone}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Navigation */}
          <div className="flex items-center rounded-[8px] border border-border-strong bg-surface p-0.5">
            <button
              type="button"
              aria-label="Previous period"
              onClick={() => step(-1)}
              className="rounded-[6px] p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(today)}
              className="rounded-[6px] px-2.5 py-1 text-[13px] font-medium text-ink hover:bg-surface-subtle"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next period"
              onClick={() => step(1)}
              className="rounded-[6px] p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Doctor filter */}
          <select
            aria-label="Filter by doctor"
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="h-[36px] rounded-[8px] border border-border-strong bg-surface px-3 text-[13px] text-ink focus:border-primary focus:outline-none"
          >
            <option value="">All doctors{data ? ` (${data.doctors.length})` : ''}</option>
            {data?.doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
                {!d.isActive ? ' (Inactive)' : ''}
              </option>
            ))}
          </select>

          {/* View switcher: Month / Week / Day */}
          <div
            role="tablist"
            aria-label="Calendar view"
            className="flex items-center rounded-[8px] border border-border-strong bg-surface p-0.5"
          >
            {(['month', 'week', 'day'] as CalendarView[]).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`rounded-[6px] px-3 py-1 text-[13px] font-medium capitalize transition-colors ${
                  view === v
                    ? 'bg-primary text-white'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            size="sm"
            aria-label="Refresh"
            leftIcon={<RefreshCw size={14} />}
            loading={loading && !!data}
            onClick={() => void load()}
          >
            Refresh
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus size={15} />}
            onClick={() => setCreateDate(anchorDate)}
          >
            New booking
          </Button>
        </div>
      </div>

      {/* Status summary bar */}
      {data && (
        <div className="flex flex-wrap items-center gap-2">
          {SUMMARY_ORDER.map((s) => (
            <Badge key={s} tone={BOOKING_STATUS_TONE[s]}>
              {BOOKING_STATUS_LABEL[s]}: {data.counts[s] ?? 0}
            </Badge>
          ))}
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      {loading && !data && (
        <Card className="py-20 text-center text-[13px] text-ink-muted">Loading calendar...</Card>
      )}

      {data && view === 'month' && (
        <MonthGrid
          days={range.days}
          monthPrefix={range.monthPrefix}
          today={today}
          bookingsByDate={bookingsByDate}
          onSelectBooking={setSelected}
          onOpenDay={openDay}
          onCreateForDay={setCreateDate}
        />
      )}

      {data && (view === 'week' || view === 'day') && (
        <TimeGrid
          days={range.days}
          today={today}
          nowMinutes={nowMinutes}
          bookingsByDate={bookingsByDate}
          onSelectBooking={setSelected}
          onOpenDay={view === 'week' ? openDay : undefined}
          onCreateForDay={setCreateDate}
        />
      )}

      {/* Booking detail modal */}
      <Modal
        open={Boolean(selected)}
        title={selected?.patient?.fullName ?? 'Booking details'}
        description={selected ? `${selected.doctorName}${selected.specialty ? ` · ${selected.specialty}` : ''}` : undefined}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[13px] text-ink-muted">{selected.reference}</span>
              <Badge tone={BOOKING_STATUS_TONE[selected.status]}>
                {BOOKING_STATUS_LABEL[selected.status]}
              </Badge>
            </div>

            <div className="space-y-2.5 rounded-[10px] border border-border bg-surface-subtle/60 p-4 text-[14px]">
              <div className="flex items-center gap-2.5 text-ink">
                <Clock size={15} className="text-ink-muted" />
                <span>
                  {formatDay(selected.date)} · {selected.startTime}–{selected.endTime}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-ink">
                <Stethoscope size={15} className="text-ink-muted" />
                <span>
                  {selected.doctorName}
                  {selected.specialty ? ` · ${selected.specialty}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-ink">
                <User size={15} className="text-ink-muted" />
                <span>{selected.patient?.fullName ?? '—'}</span>
              </div>
              {selected.patient?.phone && (
                <div className="flex items-center gap-2.5 text-ink-secondary">
                  <Phone size={15} className="text-ink-muted" />
                  <span>{selected.patient.phone}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setSelected(null)}>
                Close
              </Button>
              <Link to="/admin/bookings">
                <Button variant="primary" size="sm">
                  Manage in Bookings
                </Button>
              </Link>
            </div>
          </div>
        )}
      </Modal>

      <CreateBookingModal
        open={Boolean(createDate)}
        initialDate={createDate ?? today}
        initialDoctorId={doctorId || undefined}
        today={today}
        doctors={data?.doctors ?? []}
        onClose={() => setCreateDate(null)}
        onCreated={() => void load()}
      />
    </div>
  );
}

/* ---------- Month View (standard 7-column Sun–Sat grid) ---------- */

interface MonthGridProps {
  days: string[];
  monthPrefix: string;
  today: string;
  bookingsByDate: Map<string, CalendarRangeBooking[]>;
  onSelectBooking: (b: CalendarRangeBooking) => void;
  onOpenDay: (isoDate: string) => void;
  onCreateForDay: (isoDate: string) => void;
}

function MonthGrid({
  days,
  monthPrefix,
  today,
  bookingsByDate,
  onSelectBooking,
  onOpenDay,
  onCreateForDay,
}: MonthGridProps) {
  const MAX_VISIBLE = 3;

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          {/* Weekday header */}
          <div className="grid grid-cols-7 border-b border-border bg-surface-subtle text-center text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            {WEEKDAY_SHORT.map((w) => (
              <div key={w} className="border-r border-border py-2.5 last:border-r-0">
                {w}
              </div>
            ))}
          </div>

          {/* Date cells */}
          <div className="grid grid-cols-7">
            {days.map((iso) => {
              const inMonth = iso.startsWith(monthPrefix);
              const isToday = iso === today;
              const dayNum = Number(iso.slice(8, 10));
              const items = bookingsByDate.get(iso) ?? [];
              const visible = items.slice(0, MAX_VISIBLE);
              const extra = items.length - visible.length;

              return (
                <div
                  key={iso}
                  onClick={() => onOpenDay(iso)}
                  className={`group min-h-[126px] cursor-pointer border-r border-b border-border p-2 transition-colors last:border-r-0 hover:bg-surface-subtle/40 ${
                    inMonth ? 'bg-surface' : 'bg-surface-subtle/50'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-medium ${
                        isToday
                          ? 'bg-primary font-semibold text-white'
                          : inMonth
                            ? 'text-ink'
                            : 'text-ink-muted/60'
                      }`}
                    >
                      {dayNum}
                    </span>
                    <div className="flex items-center gap-1">
                      {items.length > 0 && (
                        <span className="text-[11px] font-medium text-ink-muted">
                          {items.length}
                        </span>
                      )}
                      {iso >= today && (
                        <button
                          type="button"
                          aria-label={`New booking on ${iso}`}
                          title={`New booking on ${iso}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCreateForDay(iso);
                          }}
                          className="rounded-[5px] p-0.5 text-ink-muted opacity-0 transition-opacity hover:bg-primary/10 hover:text-primary group-hover:opacity-100"
                        >
                          <Plus size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    {visible.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectBooking(b);
                        }}
                        title={`${b.startTime}–${b.endTime} · ${b.patient?.fullName ?? 'Patient'} · ${b.doctorName}`}
                        className={`block w-full truncate rounded-[5px] border-l-[3px] px-1.5 py-0.5 text-left text-[11px] leading-snug transition-colors ${EVENT_PILL_STYLE[b.status]}`}
                      >
                        <span className="font-semibold">{b.startTime}</span>{' '}
                        <span>{b.patient?.fullName ?? 'Patient'}</span>
                      </button>
                    ))}
                    {extra > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDay(iso);
                        }}
                        className="block w-full rounded-[4px] px-1.5 py-0.5 text-left text-[11px] font-semibold text-primary hover:bg-primary/10"
                      >
                        +{extra} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ---------- Week & Day Time-Grid View ---------- */

interface TimeGridProps {
  days: string[];
  today: string;
  nowMinutes: number;
  bookingsByDate: Map<string, CalendarRangeBooking[]>;
  onSelectBooking: (b: CalendarRangeBooking) => void;
  onOpenDay?: (isoDate: string) => void;
  onCreateForDay: (isoDate: string) => void;
}

function TimeGrid({
  days,
  today,
  nowMinutes,
  bookingsByDate,
  onSelectBooking,
  onOpenDay,
  onCreateForDay,
}: TimeGridProps) {
  const { startHour, endHour } = useMemo(() => {
    let minMin = DEFAULT_START_HOUR * 60;
    let maxMin = DEFAULT_END_HOUR * 60;
    for (const d of days) {
      for (const b of bookingsByDate.get(d) ?? []) {
        const s = parseMinutes(b.startTime);
        const e = parseMinutes(b.endTime);
        if (s < minMin) minMin = s;
        if (e > maxMin) maxMin = e;
      }
    }
    const sh = Math.max(0, Math.floor(minMin / 60));
    const eh = Math.min(24, Math.max(sh + 1, Math.ceil(maxMin / 60)));
    return { startHour: sh, endHour: eh };
  }, [days, bookingsByDate]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour],
  );
  const startMinutes = startHour * 60;
  const endMinutes = endHour * 60;
  const totalHeight = hours.length * HOUR_HEIGHT;
  const isWeek = days.length > 1;
  const nowInRange = nowMinutes >= startMinutes && nowMinutes <= endMinutes;
  const nowTop = ((nowMinutes - startMinutes) / 60) * HOUR_HEIGHT;

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <div className={isWeek ? 'min-w-[820px]' : 'min-w-[360px]'}>
          {/* Day column headers */}
          <div className="flex border-b border-border bg-surface-subtle">
            <div className="w-[64px] shrink-0 border-r border-border px-2 py-2.5 text-right text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Time
            </div>
            <div
              className="grid flex-1"
              style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
            >
              {days.map((iso) => {
                const d = new Date(`${iso}T00:00:00Z`);
                const weekday = WEEKDAY_SHORT[d.getUTCDay()];
                const dayNum = d.getUTCDate();
                const isToday = iso === today;
                const count = (bookingsByDate.get(iso) ?? []).length;

                return (
                  <div
                    key={iso}
                    className={`group relative flex flex-col items-center justify-center border-r border-border py-2 last:border-r-0 ${
                      onOpenDay ? 'cursor-pointer hover:bg-surface' : ''
                    }`}
                    onClick={() => onOpenDay?.(iso)}
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      {weekday}
                    </span>
                    <span
                      className={`mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-[14px] font-semibold ${
                        isToday ? 'bg-primary text-white' : 'text-ink'
                      }`}
                    >
                      {dayNum}
                    </span>
                    <span className="mt-0.5 text-[11px] text-ink-muted">
                      {count} {count === 1 ? 'apt' : 'apts'}
                    </span>
                    {iso >= today && (
                      <button
                        type="button"
                        aria-label={`New booking on ${iso}`}
                        title={`New booking on ${iso}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCreateForDay(iso);
                        }}
                        className="absolute top-1.5 right-1.5 rounded-[5px] p-1 text-ink-muted opacity-0 transition-opacity hover:bg-primary/10 hover:text-primary group-hover:opacity-100"
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Scrollable time grid */}
          <div className="relative flex" style={{ height: totalHeight }}>
            {/* Left hour axis */}
            <div className="relative w-[64px] shrink-0 border-r border-border bg-surface-subtle/40">
              {hours.map((hour, idx) => (
                <div
                  key={hour}
                  className="absolute right-0 left-0 pr-2 text-right text-[11px] font-medium text-ink-muted"
                  style={{ top: idx * HOUR_HEIGHT - 7 }}
                >
                  {idx === 0 ? '' : formatHour(hour)}
                </div>
              ))}
            </div>

            {/* Day columns */}
            <div
              className="grid flex-1"
              style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
            >
              {days.map((iso) => {
                const positioned = layoutDayBookings(bookingsByDate.get(iso) ?? []);
                const isToday = iso === today;

                return (
                  <div
                    key={iso}
                    className={`relative border-r border-border last:border-r-0 ${
                      isToday ? 'bg-primary/[0.02]' : ''
                    }`}
                  >
                    {/* Hour & half-hour gridlines */}
                    {hours.map((hour, idx) => (
                      <div
                        key={hour}
                        className="pointer-events-none absolute right-0 left-0 border-t border-border/80"
                        style={{ top: idx * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                      >
                        <div
                          className="border-t border-dashed border-border/40"
                          style={{ marginTop: HOUR_HEIGHT / 2 }}
                        />
                      </div>
                    ))}

                    {/* Positioned bookings with automatic side-by-side overlap lanes */}
                    {positioned.map(({ booking, startMin, endMin, col, colCount }) => {
                      const top = ((startMin - startMinutes) / 60) * HOUR_HEIGHT;
                      const height = Math.max(24, ((endMin - startMin) / 60) * HOUR_HEIGHT - 2);
                      const widthPct = 100 / colCount;
                      const leftPct = col * widthPct;
                      const isCompact = height < 44;

                      return (
                        <button
                          key={booking.id}
                          type="button"
                          onClick={() => onSelectBooking(booking)}
                          title={`${booking.startTime}–${booking.endTime} · ${booking.patient?.fullName ?? 'Patient'} · ${booking.doctorName}`}
                          className={`absolute z-10 overflow-hidden rounded-[6px] border border-border/60 border-l-[3px] px-2 py-1 text-left shadow-xs transition-colors ${EVENT_PILL_STYLE[booking.status]}`}
                          style={{
                            top: top + 1,
                            height,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[12px] font-semibold leading-tight">
                              {booking.patient?.fullName ?? 'Patient'}
                            </span>
                            <span className="shrink-0 text-[10px] font-medium opacity-75">
                              {booking.startTime}
                            </span>
                          </div>
                          {!isCompact && (
                            <p className="mt-0.5 truncate text-[11px] opacity-80">
                              {booking.doctorName} · {BOOKING_STATUS_LABEL[booking.status]}
                            </p>
                          )}
                        </button>
                      );
                    })}

                    {/* Current-time indicator line */}
                    {isToday && nowInRange && (
                      <div
                        className="pointer-events-none absolute right-0 left-0 z-20 flex items-center"
                        style={{ top: nowTop }}
                      >
                        <span className="-ml-1.5 h-2.5 w-2.5 rounded-full bg-rose-500" />
                        <div className="h-[2px] flex-1 bg-rose-500" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
