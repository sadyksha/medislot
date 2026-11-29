import { useCallback, useEffect, useState } from 'react';
import { auditApi, getApiErrorMessage, type AuditListFilters } from 'api';
import { useAuth } from 'context/AuthContext';
import type { AuditListResponse } from 'types';
import { Alert, Badge, Button, Card } from 'shared/components';
import { addDays, todayInTimezone } from '../../../lib/clinic-date';
import {
  actorRoleLabel,
  AUDIT_ACTION_OPTIONS,
  auditActionLabel,
  summarizeMetadata,
} from '../../../lib/audit-labels';

const PAGE_SIZE = 25;

/** Who changed what, and when. Times are shown in the clinic's timezone. */
export function AuditPage() {
  const { user } = useAuth();
  const timezone = user?.clinic?.timezone ?? undefined;

  const [to, setTo] = useState(() => todayInTimezone(timezone));
  const [from, setFrom] = useState(() => addDays(todayInTimezone(timezone), -6));
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AuditListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const filters: AuditListFilters = { from, to, page, pageSize: PAGE_SIZE, action: action || undefined };
    try {
      setData(await auditApi.list(filters));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load the audit trail'));
    } finally {
      setLoading(false);
    }
  }, [from, to, action, page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const total = data?.total ?? 0;
  const firstRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, total);
  const hasNext = page * PAGE_SIZE < total;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Audit trail</h1>
        <p className="mt-1 text-[14px] text-ink-secondary">
          Every change made in this clinic: who did it, when, and what changed. Entries cannot be edited.
        </p>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[170px_170px_1fr]">
          <label className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
            From
            <input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(e) => {
                if (e.target.value) {
                  setFrom(e.target.value);
                  setPage(1);
                }
              }}
              className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] normal-case tracking-normal text-ink focus:border-primary focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
            To
            <input
              type="date"
              aria-label="To date"
              value={to}
              onChange={(e) => {
                if (e.target.value) {
                  setTo(e.target.value);
                  setPage(1);
                }
              }}
              className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] normal-case tracking-normal text-ink focus:border-primary focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
            Type of change
            <select
              aria-label="Filter by type of change"
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] normal-case tracking-normal text-ink focus:border-primary focus:outline-none"
            >
              <option value="">All changes</option>
              {AUDIT_ACTION_OPTIONS.map((a) => (
                <option key={a} value={a}>
                  {auditActionLabel(a)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const today = todayInTimezone(timezone);
              setTo(today);
              setFrom(addDays(today, -6));
              setPage(1);
            }}
          >
            Last 7 days
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const today = todayInTimezone(timezone);
              setTo(today);
              setFrom(today);
              setPage(1);
            }}
          >
            Today
          </Button>
        </div>
      </Card>

      {error && <Alert tone="danger">{error}</Alert>}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-[14px]">
            <thead className="border-b border-border bg-surface-subtle text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Who</th>
                <th className="px-4 py-3">What</th>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                    Loading the audit trail...
                  </td>
                </tr>
              )}
              {data && data.items.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                    No changes in this period.
                  </td>
                </tr>
              )}
              {data?.items.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-0 align-top hover:bg-surface-subtle/60">
                  <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                    {new Date(row.createdAt).toLocaleString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                      timeZone: data.timezone || undefined,
                    })}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{row.actor?.fullName ?? 'System'}</p>
                    <p className="text-[12px] text-ink-muted">
                      {actorRoleLabel(row.actorRole)}
                      {row.ipAddress ? ` · ${row.ipAddress}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={row.action.includes('reject') || row.action.includes('cancel') ? 'warning' : 'info'}>
                      {auditActionLabel(row.action)}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <p className="text-ink-secondary">{row.entityType.replace(/_/g, ' ')}</p>
                    <p className="font-mono text-[11px] text-ink-muted">{row.entityId.slice(0, 8)}</p>
                  </td>
                  <td className="max-w-[360px] px-4 py-3 text-[13px] text-ink-secondary">
                    {summarizeMetadata(row.metadata) || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-ink-secondary sm:flex-row">
          <span>
            {total === 0 ? 'No entries' : `Showing ${firstRow}–${lastRow} of ${total}`}
            {data?.timezone ? ` · times in ${data.timezone}` : ''}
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
    </div>
  );
}
