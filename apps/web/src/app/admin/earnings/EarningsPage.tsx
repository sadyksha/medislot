import { useEffect, useState } from 'react';
import { invoicesApi, getApiErrorMessage } from 'api';
import type { EarningsResponse } from 'types';
import { Card, Input } from 'shared/components';
import { formatAmount, formatDay, localIsoDate } from '../billing/format';

const MAX_RANGE_DAYS = 366;

/** Returns a user-facing problem with the range, or null when it can be queried. */
function rangeProblem(from: string, to: string): string | null {
  if (!from || !to) return 'Choose both a start and an end date.';
  if (from > to) return 'The start date must be on or before the end date.';
  const days =
    (Date.UTC(...splitDate(to)) - Date.UTC(...splitDate(from))) / (24 * 60 * 60 * 1000) + 1;
  if (days > MAX_RANGE_DAYS) return `Choose a range of ${MAX_RANGE_DAYS} days or fewer.`;
  return null;
}

function splitDate(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m - 1, d];
}

export function EarningsPage() {
  const [from, setFrom] = useState(() => localIsoDate(-6));
  const [to, setTo] = useState(() => localIsoDate(0));
  const [data, setData] = useState<EarningsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const problem = rangeProblem(from, to);

  useEffect(() => {
    if (rangeProblem(from, to)) return; // The range message is shown instead, so there is nothing to fetch.
    invoicesApi
      .earnings(from, to)
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((err) => setError(getApiErrorMessage(err, 'Could not load earnings')))
      .finally(() => setLoading(false));
  }, [from, to]);

  const changeRange = (nextFrom: string, nextTo: string) => {
    setLoading(true);
    setFrom(nextFrom);
    setTo(nextTo);
  };

  const currency = data?.currency ?? 'GBP';
  const collectedMinor = data ? Math.round(Number(data.collected.amount) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Earnings</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Money collected by payment date, and invoices still waiting for payment by issue date.
            {data && <span> Days follow the clinic timezone ({data.timezone}).</span>}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:w-[340px]">
          <Input
            label="From"
            type="date"
            value={from}
            onChange={(e) => changeRange(e.target.value, to)}
          />
          <Input label="To" type="date" value={to} onChange={(e) => changeRange(from, e.target.value)} />
        </div>
      </div>

      {problem && (
        <p role="alert" className="rounded-[7px] border border-danger/20 bg-danger-bg px-4 py-3 text-[13px] text-danger">
          {problem}
        </p>
      )}
      {!problem && error && (
        <p role="alert" className="rounded-[7px] border border-danger/20 bg-danger-bg px-4 py-3 text-[13px] text-danger">
          {error}
        </p>
      )}

      {!problem && !error && loading && !data && (
        <p className="py-12 text-center text-[13px] text-ink-muted">Loading earnings...</p>
      )}

      {!problem && data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="p-5">
              <p className="text-[13px] text-ink-secondary">Collected</p>
              <p className="mt-1 text-[28px] font-semibold tracking-[-0.02em] tabular-nums text-ink">
                {formatAmount(data.collected.amount, currency)}
              </p>
              <p className="mt-1 text-[13px] text-ink-muted">
                {data.collected.count} paid {data.collected.count === 1 ? 'invoice' : 'invoices'}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-[13px] text-ink-secondary">Outstanding</p>
              <p className="mt-1 text-[28px] font-semibold tracking-[-0.02em] tabular-nums text-warning">
                {formatAmount(data.outstanding.amount, currency)}
              </p>
              <p className="mt-1 text-[13px] text-ink-muted">
                {data.outstanding.count} unpaid {data.outstanding.count === 1 ? 'invoice' : 'invoices'} issued in this range
              </p>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <section className="space-y-3">
              <h2 className="text-[18px] font-semibold text-ink">Daily</h2>
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-border bg-surface-subtle text-ink-muted">
                      <tr>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 text-right font-medium">Paid invoices</th>
                        <th className="px-4 py-3 text-right font-medium">Collected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {[...data.days].reverse().map((day) => (
                        <tr key={day.date} className={day.count === 0 ? 'text-ink-muted' : 'text-ink'}>
                          <td className="px-4 py-2.5">{formatDay(day.date)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{day.count}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {formatAmount(day.amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </section>

            <section className="space-y-3">
              <h2 className="text-[18px] font-semibold text-ink">By doctor</h2>
              <Card className="overflow-hidden">
                {data.doctors.length === 0 ? (
                  <p className="px-6 py-12 text-center text-[13px] text-ink-muted">No payments in this range.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {data.doctors.map((doctor) => {
                      const share =
                        collectedMinor > 0
                          ? Math.round((Math.round(Number(doctor.amount) * 100) / collectedMinor) * 100)
                          : 0;
                      return (
                        <li key={doctor.doctorId} className="space-y-2 px-4 py-3">
                          <div className="flex items-center justify-between gap-3 text-[13px]">
                            <span className="font-medium text-ink">{doctor.fullName}</span>
                            <span className="tabular-nums text-ink">{formatAmount(doctor.amount, currency)}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg" aria-hidden="true">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                            </div>
                            <span className="w-24 text-right text-[12px] text-ink-muted">
                              {doctor.count} {doctor.count === 1 ? 'invoice' : 'invoices'}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
