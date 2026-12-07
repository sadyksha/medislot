import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Search } from 'lucide-react';
import { doctorPortalApi, getApiErrorMessage } from 'api';
import type { BookingRow } from 'types';
import { Alert, Badge, Card, EmptyState } from 'shared/components';
import { formatDay } from '../../lib/clinic-date';
import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE } from '../../lib/booking-status';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

interface UpcomingTabProps {
  today: string;
}

export function UpcomingTab({ today }: UpcomingTabProps) {
  const [horizonDays, setHorizonDays] = useState<7 | 14>(7);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const from = useMemo(() => shiftIsoDate(today, 1), [today]);
  const to = useMemo(() => shiftIsoDate(today, horizonDays), [today, horizonDays]);

  useEffect(() => {
    let cancelled = false;
    doctorPortalApi
      .bookings({ from, to, pageSize: 100 })
      .then((res) => {
        if (!cancelled) {
          setItems(res.items.filter((b) => b.status !== 'cancelled'));
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(getApiErrorMessage(err, 'Could not load upcoming appointments.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (b) =>
        (b.patient?.fullName ?? '').toLowerCase().includes(q) ||
        (b.patient?.phone ?? '').toLowerCase().includes(q) ||
        b.reference.toLowerCase().includes(q),
    );
  }, [items, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, BookingRow[]>();
    for (const b of filtered) {
      const list = map.get(b.bookingDate) ?? [];
      list.push(b);
      map.set(b.bookingDate, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          {([7, 14] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => {
                setHorizonDays(days);
                setLoading(true);
              }}
              className={`rounded-[7px] border px-3 py-1.5 text-[13px] font-medium transition ${
                horizonDays === days
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-surface text-ink-secondary hover:text-ink'
              }`}
            >
              Next {days} days
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="search"
            aria-label="Search upcoming appointments"
            placeholder="Search patient or reference..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-[7px] border border-border bg-surface pl-8 pr-3 text-[13px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {loading ? (
        <Card className="px-5 py-12 text-center text-[13px] text-ink-muted">
          Loading upcoming schedule...
        </Card>
      ) : grouped.length === 0 ? (
        <Card className="p-8">
          <EmptyState icon={<CalendarDays size={22} />} title="No upcoming appointments">
            {search.trim()
              ? 'No upcoming appointments match your search.'
              : `You have no appointments scheduled between ${formatDay(from)} and ${formatDay(to)}.`}
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map(([date, dayBookings]) => (
            <Card key={date} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-surface-subtle px-5 py-3">
                <h3 className="text-[14px] font-semibold text-ink">{formatDay(date)}</h3>
                <span className="text-[12px] font-medium text-ink-muted">
                  {dayBookings.length} {dayBookings.length === 1 ? 'appointment' : 'appointments'}
                </span>
              </div>
              <ul className="divide-y divide-border">
                {dayBookings.map((b) => (
                  <li
                    key={b.id}
                    className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary">
                          <Clock size={13} />
                          {b.startTime}–{b.endTime}
                        </span>
                        <span className="text-[14px] font-medium text-ink">
                          {b.patient?.fullName ?? 'Patient'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12px] text-ink-muted">
                        {b.patient?.phone ? `${b.patient.phone} · ` : ''}
                        {b.reference}
                      </p>
                      {b.visitNotes && (
                        <p className="mt-1 text-[12px] text-ink-secondary">Note: {b.visitNotes}</p>
                      )}
                    </div>
                    <Badge tone={BOOKING_STATUS_TONE[b.status]}>
                      {BOOKING_STATUS_LABEL[b.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
