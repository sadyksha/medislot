import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { getApiErrorMessage, getConflictingBookings, schedulesApi, type OverridePayload } from 'api';
import type { ConflictingBooking, DateOverride, OverrideType } from 'types';
import { Badge, Button, Card, Input, Modal } from 'shared/components';
import { ConflictPanel } from './ConflictPanel';
import {
  addDaysIso,
  formatDateLabel,
  formatTimeRange,
  OVERRIDE_TYPE_HELP,
  OVERRIDE_TYPE_LABELS,
  todayIso,
  toMinutes,
} from './schedule-utils';

const WINDOW_DAYS = 90;

type Feedback = { type: 'success' | 'error'; message: string } | null;

export function DateOverridesPanel({ doctorId }: { doctorId: string }) {
  const [overrides, setOverrides] = useState<DateOverride[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const today = todayIso();
  const windowEnd = addDaysIso(today, WINDOW_DAYS);

  const reload = useCallback(
    () =>
      schedulesApi
        .listOverrides(doctorId, today, windowEnd)
        .then(setOverrides)
        .catch((err) =>
          setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Failed to load date exceptions') }),
        ),
    [doctorId, today, windowEnd],
  );

  useEffect(() => {
    schedulesApi
      .listOverrides(doctorId, today, windowEnd)
      .then(setOverrides)
      .catch((err) =>
        setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Failed to load date exceptions') }),
      )
      .finally(() => setLoading(false));
  }, [doctorId, today, windowEnd]);

  const handleRemove = async (override: DateOverride) => {
    const verb = override.type === 'blocked_slot' ? 'Unblock' : 'Remove';
    if (!window.confirm(`${verb} ${OVERRIDE_TYPE_LABELS[override.type].toLowerCase()} on ${formatDateLabel(override.overrideDate)}?`)) {
      return;
    }
    setRemovingId(override.id);
    setFeedback(null);
    try {
      await schedulesApi.deleteOverride(doctorId, override.id);
      setFeedback({
        type: 'success',
        message: `${verb === 'Unblock' ? 'Unblocked' : 'Removed'} ${formatDateLabel(override.overrideDate)}. Availability has been recalculated.`,
      });
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Failed to remove exception') });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Date exceptions</h2>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Days off, custom hours, and blocked time for the next {WINDOW_DAYS} days.
          </p>
        </div>
        <Button size="sm" leftIcon={<Plus size={14} />} onClick={() => setAdding(true)}>
          Add exception
        </Button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`mx-5 mt-4 rounded-[7px] border px-4 py-3 text-[13px] ${
            feedback.type === 'success'
              ? 'border-success/20 bg-success-bg text-success'
              : 'border-danger/20 bg-danger-bg text-danger'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {loading ? (
        <p className="px-5 py-10 text-center text-[13px] text-ink-muted">Loading exceptions...</p>
      ) : overrides.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
          <CalendarOff size={22} className="text-ink-muted" />
          <p className="text-[13px] text-ink-muted">No exceptions in this period.</p>
        </div>
      ) : (
        <table className="mt-2 w-full text-left text-[14px]">
          <thead className="border-b border-border bg-surface-subtle text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
            <tr>
              <th className="px-5 py-3">Date</th>
              <th className="px-5 py-3">Type</th>
              <th className="px-5 py-3">Time</th>
              <th className="px-5 py-3">Reason</th>
              <th className="px-5 py-3 text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {overrides.map((o) => (
              <tr key={o.id}>
                <td className="px-5 py-3 font-medium text-ink">{formatDateLabel(o.overrideDate)}</td>
                <td className="px-5 py-3">
                  <Badge tone={o.type === 'custom_hours' ? 'info' : o.type === 'day_off' ? 'warning' : 'neutral'}>
                    {OVERRIDE_TYPE_LABELS[o.type]}
                  </Badge>
                </td>
                <td className="px-5 py-3 tabular-nums text-ink-secondary">
                  {formatTimeRange(o.startTime, o.endTime)}
                </td>
                <td className="px-5 py-3 text-ink-secondary">{o.reason ?? '—'}</td>
                <td className="px-5 py-3 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 size={14} />}
                    loading={removingId === o.id}
                    onClick={() => void handleRemove(o)}
                  >
                    {o.type === 'blocked_slot' ? 'Unblock' : 'Remove'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {adding && (
        <AddOverrideModal
          doctorId={doctorId}
          minDate={today}
          onClose={() => setAdding(false)}
          onSaved={(message) => {
            setAdding(false);
            setFeedback({ type: 'success', message });
            void reload();
          }}
        />
      )}
    </Card>
  );
}

function AddOverrideModal({
  doctorId,
  minDate,
  onClose,
  onSaved,
}: {
  doctorId: string;
  minDate: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [overrideDate, setOverrideDate] = useState(minDate);
  const [type, setType] = useState<OverrideType>('day_off');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<ConflictingBooking[] | null>(null);

  const needsTimes = type !== 'day_off';

  const buildPayload = (confirmConflicts: boolean): OverridePayload => ({
    overrideDate,
    type,
    startTime: needsTimes ? startTime : null,
    endTime: needsTimes ? endTime : null,
    reason: reason.trim() || null,
    confirmConflicts,
  });

  const submit = async (confirmConflicts: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await schedulesApi.createOverride(doctorId, buildPayload(confirmConflicts));
      const label = OVERRIDE_TYPE_LABELS[type].toLowerCase();
      onSaved(`Added ${label} on ${formatDateLabel(overrideDate)}.`);
    } catch (err) {
      const bookings = getConflictingBookings(err);
      if (bookings) {
        setConflicts(bookings);
      } else {
        setError(getApiErrorMessage(err, 'Failed to save exception'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (needsTimes && toMinutes(endTime) <= toMinutes(startTime)) {
      setError('End time must be after the start time');
      return;
    }
    setConflicts(null);
    void submit(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Add date exception"
      description="Choose a date and what changes. You will see any bookings it affects before saving."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Date"
            type="date"
            min={minDate}
            value={overrideDate}
            onChange={(e) => {
              setOverrideDate(e.target.value);
              setConflicts(null);
            }}
            required
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="override-type" className="text-[13px] font-medium text-ink">
              Type
            </label>
            <select
              id="override-type"
              value={type}
              onChange={(e) => {
                setType(e.target.value as OverrideType);
                setConflicts(null);
              }}
              className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
            >
              {(Object.keys(OVERRIDE_TYPE_LABELS) as OverrideType[]).map((t) => (
                <option key={t} value={t}>
                  {OVERRIDE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <p className="text-[12px] text-ink-muted">{OVERRIDE_TYPE_HELP[type]}</p>
          </div>
        </div>

        {needsTimes && (
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Start time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />
            <Input
              label="End time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              required
            />
          </div>
        )}

        <Input
          label="Reason"
          helperText="Optional, visible to staff"
          value={reason}
          maxLength={255}
          onChange={(e) => setReason(e.target.value)}
        />

        {error && <p className="text-[13px] text-danger">{error}</p>}

        {conflicts && (
          <ConflictPanel
            title="This exception overlaps confirmed bookings"
            bookings={conflicts}
            confirming={saving}
            onKeepEditing={() => setConflicts(null)}
            onConfirm={() => void submit(true)}
          />
        )}

        {!conflicts && (
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Add exception
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}
