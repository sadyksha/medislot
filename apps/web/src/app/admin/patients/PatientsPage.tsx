import { useCallback, useEffect, useState } from 'react';
import { getApiErrorMessage, patientsApi } from 'api';
import type { PatientDetailResponse, PatientListResponse } from 'types';
import { Alert, Badge, Button, Card } from 'shared/components';

const PAGE_SIZE = 25;

const STATUS_LABEL: Record<string, string> = {
  confirmed: 'Confirmed',
  arrived: 'Arrived',
  in_session: 'In session',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  confirmed: 'info',
  arrived: 'warning',
  in_session: 'warning',
  completed: 'success',
  no_show: 'danger',
  cancelled: 'neutral',
};

/** Date-only strings such as 2026-03-05, shown without timezone shifts. */
function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Patient directory: search this clinic's patients, then open one to see their booking history. */
export function PatientsPage() {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [list, setList] = useState<PatientListResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PatientDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Wait for typing to pause before searching.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(input.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      setList(await patientsApi.list({ search: search || undefined, page, pageSize: PAGE_SIZE }));
    } catch (err) {
      setListError(getApiErrorMessage(err, 'Failed to load patients'));
    } finally {
      setListLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    const timer = setTimeout(() => void loadList(), 0);
    return () => clearTimeout(timer);
  }, [loadList]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      setDetail(await patientsApi.get(id));
    } catch (err) {
      setDetail(null);
      setDetailError(getApiErrorMessage(err, 'Failed to load this patient'));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const timer = setTimeout(() => void loadDetail(selectedId), 0);
    return () => clearTimeout(timer);
  }, [selectedId, loadDetail]);

  const total = list?.total ?? 0;
  const firstRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, total);
  const hasNext = page * PAGE_SIZE < total;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Patients</h1>
        <p className="mt-1 text-[14px] text-ink-secondary">
          Everyone who has booked with this clinic. Search by name or phone, then open a patient to see their visits.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card className="p-4">
            <label className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              Search
              <input
                type="search"
                aria-label="Search patients by name or phone"
                placeholder="Name or phone number"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] normal-case tracking-normal text-ink focus:border-primary focus:outline-none"
              />
            </label>
          </Card>

          {listError && <Alert tone="danger">{listError}</Alert>}

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[14px]">
                <thead className="border-b border-border bg-surface-subtle text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Visits</th>
                    <th className="px-4 py-3">Last visit</th>
                  </tr>
                </thead>
                <tbody>
                  {listLoading && !list && (
                    <tr>
                      <td colSpan={4} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                        Loading patients...
                      </td>
                    </tr>
                  )}
                  {list && list.items.length === 0 && !listLoading && (
                    <tr>
                      <td colSpan={4} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                        {search ? `No patients match "${search}".` : 'No patients yet.'}
                      </td>
                    </tr>
                  )}
                  {list?.items.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`cursor-pointer border-b border-border last:border-0 hover:bg-surface-subtle/60 ${
                        selectedId === p.id ? 'bg-surface-subtle' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-medium text-ink">{p.fullName}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">{p.phone}</td>
                      <td className="px-4 py-3 text-ink-secondary">{p.visits}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">{formatDate(p.lastVisitDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-ink-secondary sm:flex-row">
              <span>{total === 0 ? 'No patients' : `Showing ${firstRow}–${lastRow} of ${total}`}</span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || listLoading}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button variant="outline" size="sm" disabled={!hasNext || listLoading} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </div>
          </Card>
        </div>

        <Card className="self-start p-5">
          {!selectedId && (
            <p className="py-10 text-center text-[13px] text-ink-muted">Select a patient to see their visits.</p>
          )}
          {selectedId && detailLoading && !detail && (
            <p className="py-10 text-center text-[13px] text-ink-muted">Loading patient...</p>
          )}
          {detailError && <Alert tone="danger">{detailError}</Alert>}
          {selectedId && detail && (
            <div className="space-y-5">
              <div>
                <h2 className="text-[20px] font-semibold text-ink">{detail.patient.fullName}</h2>
                <p className="mt-1 text-[13px] text-ink-secondary">{detail.patient.phone}</p>
                {detail.patient.email && <p className="text-[13px] text-ink-secondary">{detail.patient.email}</p>}
                <p className="mt-1 text-[12px] text-ink-muted">Registered {formatDate(detail.patient.createdAt)}</p>
              </div>

              {detail.patient.notes && (
                <div className="rounded-[7px] bg-surface-subtle p-3 text-[13px] text-ink-secondary whitespace-pre-wrap">
                  {detail.patient.notes}
                </div>
              )}

              <div>
                <h3 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                  Bookings ({detail.bookingTotal})
                </h3>
                {detail.bookings.length === 0 ? (
                  <p className="mt-2 text-[13px] text-ink-muted">No bookings yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-border">
                    {detail.bookings.map((b) => (
                      <li key={b.id} className="space-y-1 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-medium text-ink">
                            {formatDate(b.date)} · {b.startTime.slice(0, 5)}–{b.endTime.slice(0, 5)}
                          </span>
                          <Badge tone={STATUS_TONE[b.status] ?? 'neutral'}>{STATUS_LABEL[b.status] ?? b.status}</Badge>
                        </div>
                        <p className="text-[13px] text-ink-secondary">
                          {b.doctor ? `${b.doctor.fullName} · ${b.doctor.specialty}` : 'Doctor removed'}
                        </p>
                        <p className="font-mono text-[11px] text-ink-muted">{b.reference}</p>
                      </li>
                    ))}
                  </ul>
                )}
                {detail.bookingTotal > detail.bookings.length && (
                  <p className="mt-2 text-[12px] text-ink-muted">
                    Showing the latest {detail.bookings.length} of {detail.bookingTotal} bookings.
                  </p>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
