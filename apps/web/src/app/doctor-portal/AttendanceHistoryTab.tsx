import { useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, ShieldCheck } from 'lucide-react';
import { doctorPortalApi, getApiErrorMessage } from 'api';
import type { AttendanceDay } from 'types';
import { Alert, Badge, Card, EmptyState } from 'shared/components';
import { formatClockIn, formatDay } from '../../lib/clinic-date';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

interface AttendanceHistoryTabProps {
  today: string;
  timezone?: string;
}

export function AttendanceHistoryTab({ today, timezone }: AttendanceHistoryTabProps) {
  const [rangeDays, setRangeDays] = useState<14 | 30>(14);
  const [items, setItems] = useState<AttendanceDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const from = useMemo(() => shiftIsoDate(today, -(rangeDays - 1)), [today, rangeDays]);

  useEffect(() => {
    let cancelled = false;
    doctorPortalApi
      .history(from, today)
      .then((res) => {
        if (!cancelled) {
          setItems([...res.items].sort((a, b) => b.date.localeCompare(a.date)));
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(getApiErrorMessage(err, 'Could not load attendance history.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [from, today]);

  const summary = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const row of items) {
      if (row.status === 'present') present += 1;
      else if (row.status === 'late') late += 1;
      else if (row.status === 'absent') absent += 1;
    }
    return { present, late, absent };
  }, [items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {([14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => {
                setRangeDays(days);
                setLoading(true);
              }}
              className={`rounded-[7px] border px-3 py-1.5 text-[13px] font-medium transition ${
                rangeDays === days
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-surface text-ink-secondary hover:text-ink'
              }`}
            >
              Last {days} days
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <Badge tone="success">Present: {summary.present}</Badge>
          <Badge tone="warning">Late: {summary.late}</Badge>
          <Badge tone="danger">Absent: {summary.absent}</Badge>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <Card className="overflow-hidden">
        {loading ? (
          <p className="px-5 py-12 text-center text-[13px] text-ink-muted">
            Loading attendance history...
          </p>
        ) : items.length === 0 ? (
          <div className="p-8">
            <EmptyState icon={<CalendarCheck2 size={22} />} title="No attendance records">
              Your daily check-in and check-out logs will appear here.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Check-in</th>
                  <th className="px-4 py-3">Check-out</th>
                  <th className="px-5 py-3">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((row) => (
                  <tr key={row.date} className="hover:bg-surface-subtle/50">
                    <td className="whitespace-nowrap px-5 py-3 font-medium text-ink">
                      {formatDay(row.date)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          row.status === 'present'
                            ? 'success'
                            : row.status === 'late'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {row.status === 'present'
                          ? 'Present'
                          : row.status === 'late'
                            ? 'Late'
                            : 'Absent'}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                      {formatClockIn(row.checkInAt, timezone)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                      {formatClockIn(row.checkOutAt, timezone)}
                    </td>
                    <td className="px-5 py-3">
                      {row.isManualOverride ? (
                        <Badge tone="info">Manual override</Badge>
                      ) : row.geofenceVerified ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success">
                          <ShieldCheck size={14} />
                          Geofence verified
                        </span>
                      ) : (
                        <span className="text-[12px] text-ink-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
