import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MapPin, MapPinOff, Pencil } from 'lucide-react';
import { attendanceApi, getApiErrorMessage } from 'api';
import { useAuth } from 'context/AuthContext';
import type { AttendanceDay, AttendanceListResponse, AttendanceStatus } from 'types';
import { Alert, Badge, Button, Card, Input, Modal } from 'shared/components';
import { formatClockIn, formatDay, todayInTimezone } from '../../../lib/clinic-date';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: 'Present',
  late: 'Late',
  absent: 'Absent',
};

const STATUS_TONE: Record<AttendanceStatus, Tone> = {
  present: 'success',
  late: 'warning',
  absent: 'danger',
};

type Feedback = { type: 'success' | 'danger'; message: string } | null;

/**
 * Who checked in today, and whether each check-in was inside the clinic's radius. An admin can
 * correct a day, but the reason is always recorded and the change is audited.
 */
export function AttendancePage() {
  const { user } = useAuth();
  const timezone = user?.clinic?.timezone ?? '';

  const [date, setDate] = useState(() => todayInTimezone(timezone));
  const [data, setData] = useState<AttendanceListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [overrideTarget, setOverrideTarget] = useState<AttendanceDay | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await attendanceApi.list(date));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load attendance'));
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load, reloadKey]);

  const items = data?.items ?? [];
  const count = (s: AttendanceStatus) => items.filter((i) => i.status === s).length;
  const noRecord = items.filter((i) => i.status === null).length;
  const tz = data?.timezone || timezone || undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Attendance</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Check-ins are verified against the clinic location. Use an override to correct a day, with a reason.
          </p>
        </div>
        <input
          type="date"
          aria-label="Attendance date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="Present" value={count('present')} />
        <SummaryCard label="Late" value={count('late')} />
        <SummaryCard label="Absent" value={count('absent')} />
        <SummaryCard label="No record" value={noRecord} />
      </div>

      {feedback && <Alert tone={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.message}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      <Card className="overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-[16px] font-semibold text-ink">{data ? formatDay(date) : 'Doctors'}</h2>
          <p className="text-[13px] text-ink-secondary">
            Times are in the clinic timezone{tz ? ` (${tz})` : ''}.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[14px]">
            <thead className="border-b border-border bg-surface-subtle text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              <tr>
                <th className="px-4 py-3">Doctor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Check-in</th>
                <th className="px-4 py-3">Check-out</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                    Loading attendance...
                  </td>
                </tr>
              )}
              {data && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-[13px] text-ink-muted">
                    No doctors at this clinic yet.
                  </td>
                </tr>
              )}
              {items.map((row) => (
                <tr key={row.doctorId} className="border-b border-border last:border-0 hover:bg-surface-subtle/60">
                  <td className="px-4 py-3 font-medium text-ink">{row.doctor.fullName}</td>
                  <td className="px-4 py-3">
                    {row.status ? (
                      <div className="flex flex-col items-start gap-1">
                        <Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
                        {row.derived && <span className="text-[12px] text-ink-muted">From schedule</span>}
                      </div>
                    ) : (
                      <Badge tone="neutral">No record</Badge>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                    {formatClockIn(row.checkInAt, tz)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                    {formatClockIn(row.checkOutAt, tz)}
                  </td>
                  <td className="px-4 py-3">
                    {row.checkInAt ? (
                      <div className="flex flex-col gap-0.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
                            row.geofenceVerified ? 'text-success' : 'text-warning'
                          }`}
                        >
                          {row.geofenceVerified ? <MapPin size={14} /> : <MapPinOff size={14} />}
                          {row.geofenceVerified ? 'Verified on site' : 'Not verified'}
                        </span>
                        {row.checkInDistanceMeters !== null && (
                          <span className="text-[12px] text-ink-muted">{row.checkInDistanceMeters} m from clinic</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className="max-w-[240px] px-4 py-3 text-[13px] text-ink-secondary">
                    {row.isManualOverride ? (
                      <span>
                        <Badge tone="info">Overridden</Badge>
                        {row.overrideReason && <span className="ml-2">{row.overrideReason}</span>}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Pencil size={14} />}
                      onClick={() => setOverrideTarget(row)}
                    >
                      Override
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {overrideTarget && (
        <OverrideModal
          row={overrideTarget}
          date={date}
          onClose={() => setOverrideTarget(null)}
          onDone={(message) => {
            setOverrideTarget(null);
            setFeedback({ type: 'success', message });
            setReloadKey((k) => k + 1);
          }}
          onError={(message) => setFeedback({ type: 'danger', message })}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">{label}</p>
      <p className="mt-1 text-[24px] font-semibold text-ink">{value}</p>
    </Card>
  );
}

function OverrideModal({
  row,
  date,
  onClose,
  onDone,
  onError,
}: {
  row: AttendanceDay;
  date: string;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [status, setStatus] = useState<AttendanceStatus>(row.status ?? 'present');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await attendanceApi.override({ doctorId: row.doctorId, date, status, reason: reason.trim() });
      onDone(`${row.doctor.fullName} is now marked ${STATUS_LABEL[status].toLowerCase()} for ${formatDay(date)}.`);
    } catch (err) {
      const message = getApiErrorMessage(err, 'Could not save the override');
      setError(message);
      onError(message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={`Override attendance: ${row.doctor.fullName}`}
      description={`${formatDay(date)}. The reason and your name are recorded in the audit log.`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="override-status" className="text-[13px] font-medium text-ink">
            Status
          </label>
          <select
            id="override-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
          >
            <option value="present">Present</option>
            <option value="late">Late</option>
            <option value="absent">Absent</option>
          </select>
        </div>
        <Input
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          minLength={3}
          maxLength={255}
          helperText="For example: checked in on the paper register, phone was not working."
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={busy}>
            Save override
          </Button>
        </div>
      </form>
    </Modal>
  );
}
