import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Plus, Save, Trash2 } from 'lucide-react';
import { getApiErrorMessage, getConflictingBookings, schedulesApi } from 'api';
import type { ConflictingBooking, WeeklyScheduleResponse } from 'types';
import { Badge, Button, Card } from 'shared/components';
import { ConflictPanel } from './ConflictPanel';
import {
  DAY_LABELS,
  type EditorDay,
  MAX_INTERVALS_PER_DAY,
  SLOT_LENGTH_OPTIONS,
  toEditorDays,
  toMinutes,
  toPayload,
  validateDays,
  WEEK_ORDER,
} from './schedule-utils';

type Feedback = { type: 'success' | 'warning' | 'error'; message: string } | null;

export function WeeklyScheduleEditor({ doctorId }: { doctorId: string }) {
  const [clinicWorkingDays, setClinicWorkingDays] = useState<number[]>([]);
  const [savedDays, setSavedDays] = useState<EditorDay[]>(() => toEditorDays([]));
  const [days, setDays] = useState<EditorDay[]>(() => toEditorDays([]));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [conflicts, setConflicts] = useState<ConflictingBooking[] | null>(null);
  const [copySource, setCopySource] = useState<number | null>(null);
  const [copyTargets, setCopyTargets] = useState<number[]>([]);

  const applyResponse = useCallback((res: WeeklyScheduleResponse) => {
    const next = toEditorDays(res.intervals);
    setClinicWorkingDays(res.clinicWorkingDays);
    setSavedDays(next);
    setDays(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    schedulesApi
      .getWeekly(doctorId)
      .then((res) => {
        if (!cancelled) applyResponse(res);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(getApiErrorMessage(err, 'Failed to load weekly hours'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doctorId, applyResponse]);

  const dirty = useMemo(() => JSON.stringify(days) !== JSON.stringify(savedDays), [days, savedDays]);
  const errors = useMemo(() => validateDays(days, clinicWorkingDays), [days, clinicWorkingDays]);
  const hasErrors = Object.keys(errors).length > 0;

  /** Any edit clears a pending conflict review, because the bookings it listed may have changed. */
  const updateDay = (dayOfWeek: number, change: (day: EditorDay) => EditorDay) => {
    setDays((prev) => prev.map((d) => (d.dayOfWeek === dayOfWeek ? change(d) : d)));
    setConflicts(null);
    setFeedback(null);
  };

  const toggleDay = (day: EditorDay) => {
    updateDay(day.dayOfWeek, (d) => ({
      ...d,
      enabled: !d.enabled,
      intervals: !d.enabled && d.intervals.length === 0 ? [{ startTime: '09:00', endTime: '13:00' }] : d.intervals,
    }));
  };

  const addInterval = (day: EditorDay) => {
    const last = day.intervals[day.intervals.length - 1];
    const startTime = last ? last.endTime : '09:00';
    const endTime = last ? addMinutesClock(startTime, 60) : '13:00';
    updateDay(day.dayOfWeek, (d) => ({
      ...d,
      intervals: [...d.intervals, { startTime, endTime }],
    }));
  };

  const removeInterval = (day: EditorDay, index: number) => {
    updateDay(day.dayOfWeek, (d) => ({
      ...d,
      intervals: d.intervals.filter((_, i) => i !== index),
    }));
  };

  const setIntervalTime = (
    day: EditorDay,
    index: number,
    key: 'startTime' | 'endTime',
    value: string,
  ) => {
    updateDay(day.dayOfWeek, (d) => ({
      ...d,
      intervals: d.intervals.map((interval, i) => (i === index ? { ...interval, [key]: value } : interval)),
    }));
  };

  const applyCopy = () => {
    if (copySource === null) return;
    const source = days.find((d) => d.dayOfWeek === copySource);
    if (!source) return;
    setDays((prev) =>
      prev.map((d) =>
        copyTargets.includes(d.dayOfWeek)
          ? {
              ...d,
              enabled: source.enabled,
              slotDuration: source.slotDuration,
              intervals: source.intervals.map((i) => ({ ...i })),
            }
          : d,
      ),
    );
    setConflicts(null);
    setFeedback({
      type: 'success',
      message: `Copied ${DAY_LABELS[copySource]} to ${copyTargets.length} day${copyTargets.length === 1 ? '' : 's'}. Save to apply.`,
    });
    setCopySource(null);
    setCopyTargets([]);
  };

  const save = async (confirmConflicts: boolean) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await schedulesApi.replaceWeekly(doctorId, toPayload(days), confirmConflicts);
      applyResponse(res);
      setConflicts(null);
      if (res.conflictingBookings.length > 0) {
        setFeedback({
          type: 'warning',
          message: `Weekly hours saved. ${res.conflictingBookings.length} confirmed booking(s) now fall outside working hours and need to be rescheduled.`,
        });
      } else {
        setFeedback({ type: 'success', message: 'Weekly hours saved.' });
      }
    } catch (err) {
      const bookings = getConflictingBookings(err);
      if (bookings) {
        setConflicts(bookings);
      } else {
        setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Failed to save weekly hours') });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    if (hasErrors) {
      setFeedback({ type: 'error', message: 'Fix the highlighted days before saving.' });
      return;
    }
    void save(false);
  };

  if (loading) {
    return (
      <Card className="p-6">
        <p className="text-[13px] text-ink-muted">Loading weekly hours...</p>
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="p-6">
        <p className="text-[13px] text-danger">{loadError}</p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-semibold text-ink">Weekly hours</h2>
            {dirty ? <Badge tone="warning">Unsaved changes</Badge> : <Badge tone="success">Saved</Badge>}
          </div>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Days that are off have no slots. Times are in the clinic timezone.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={!dirty || saving} onClick={() => setDays(savedDays)}>
            Discard
          </Button>
          <Button
            size="sm"
            leftIcon={<Save size={14} />}
            loading={saving}
            disabled={!dirty}
            onClick={handleSave}
          >
            Save hours
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`mx-5 mt-4 rounded-[7px] border px-4 py-3 text-[13px] ${
            feedback.type === 'error'
              ? 'border-danger/20 bg-danger-bg text-danger'
              : feedback.type === 'warning'
                ? 'border-warning/30 bg-warning-bg text-ink'
                : 'border-success/20 bg-success-bg text-success'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {conflicts && (
        <div className="mx-5 mt-4">
          <ConflictPanel
            title="Some confirmed bookings fall outside these hours"
            bookings={conflicts}
            confirming={saving}
            onKeepEditing={() => setConflicts(null)}
            onConfirm={() => void save(true)}
          />
        </div>
      )}

      <ul className="divide-y divide-border">
        {WEEK_ORDER.map((dayOfWeek) => {
          const day = days.find((d) => d.dayOfWeek === dayOfWeek)!;
          const isOpen = clinicWorkingDays.includes(dayOfWeek);
          const error = errors[dayOfWeek];
          const label = DAY_LABELS[dayOfWeek];

          return (
            <li key={dayOfWeek} className="grid gap-3 px-5 py-4 md:grid-cols-[180px_1fr]">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  aria-label={`${label} working`}
                  checked={day.enabled}
                  disabled={!isOpen || saving}
                  onChange={() => toggleDay(day)}
                  className="mt-1 h-4 w-4 rounded border-border-strong accent-primary disabled:opacity-40"
                />
                <div>
                  <p className="text-[14px] font-medium text-ink">{label}</p>
                  <p className="text-[12px] text-ink-muted">
                    {!isOpen ? 'Clinic closed' : day.enabled ? 'Working' : 'Day off'}
                  </p>
                </div>
              </div>

              {day.enabled && isOpen && (
                <div className="space-y-3">
                  {day.intervals.map((interval, index) => (
                    <div key={index} className="flex flex-wrap items-center gap-2">
                      <input
                        type="time"
                        aria-label={`${label} interval ${index + 1} start`}
                        value={interval.startTime}
                        onChange={(e) => setIntervalTime(day, index, 'startTime', e.target.value)}
                        className="h-[36px] rounded-[7px] border border-border-strong bg-surface px-2.5 text-[14px] text-ink focus:border-primary focus:outline-none"
                      />
                      <span className="text-[13px] text-ink-muted">to</span>
                      <input
                        type="time"
                        aria-label={`${label} interval ${index + 1} end`}
                        value={interval.endTime}
                        onChange={(e) => setIntervalTime(day, index, 'endTime', e.target.value)}
                        className="h-[36px] rounded-[7px] border border-border-strong bg-surface px-2.5 text-[14px] text-ink focus:border-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${label} interval ${index + 1}`}
                        onClick={() => removeInterval(day, index)}
                        className="rounded-[7px] p-2 text-ink-muted hover:bg-danger-bg hover:text-danger"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Plus size={14} />}
                      disabled={day.intervals.length >= MAX_INTERVALS_PER_DAY || saving}
                      onClick={() => addInterval(day)}
                    >
                      Add interval
                    </Button>
                    <label className="flex items-center gap-2 text-[13px] text-ink-secondary">
                      Slot length
                      <select
                        aria-label={`${label} slot length`}
                        value={day.slotDuration}
                        onChange={(e) =>
                          updateDay(dayOfWeek, (d) => ({ ...d, slotDuration: e.target.value }))
                        }
                        className="h-[34px] rounded-[7px] border border-border-strong bg-surface px-2 text-[13px] text-ink focus:border-primary focus:outline-none"
                      >
                        <option value="">Doctor default</option>
                        {SLOT_LENGTH_OPTIONS.map((minutes) => (
                          <option key={minutes} value={minutes}>
                            {minutes} min
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Copy size={14} />}
                      disabled={saving}
                      onClick={() => {
                        setCopySource(dayOfWeek);
                        setCopyTargets([]);
                      }}
                    >
                      Copy to…
                    </Button>
                  </div>

                  {error && <p className="text-[12px] text-danger">{error}</p>}

                  {copySource === dayOfWeek && (
                    <div className="rounded-[7px] border border-border bg-surface-subtle p-3">
                      <p className="text-[13px] font-medium text-ink">Copy {label}&apos;s hours to:</p>
                      <div className="mt-2 flex flex-wrap gap-3">
                        {WEEK_ORDER.filter((d) => d !== dayOfWeek).map((target) => (
                          <label key={target} className="flex items-center gap-1.5 text-[13px] text-ink-secondary">
                            <input
                              type="checkbox"
                              checked={copyTargets.includes(target)}
                              onChange={(e) =>
                                setCopyTargets((prev) =>
                                  e.target.checked ? [...prev, target] : prev.filter((t) => t !== target),
                                )
                              }
                              className="h-4 w-4 accent-primary"
                            />
                            {DAY_LABELS[target].slice(0, 3)}
                          </label>
                        ))}
                      </div>
                      <div className="mt-3 flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setCopySource(null)}>
                          Cancel
                        </Button>
                        <Button size="sm" disabled={copyTargets.length === 0} onClick={applyCopy}>
                          Apply to {copyTargets.length || ''} day{copyTargets.length === 1 ? '' : 's'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!isOpen && (
                <p className="text-[13px] text-ink-muted md:self-center">
                  Enable this day in clinic settings first.
                </p>
              )}
              {isOpen && !day.enabled && (
                <p className="text-[13px] text-ink-muted md:self-center">No slots offered on this day.</p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="border-t border-border bg-surface-subtle px-5 py-3 text-[12px] text-ink-muted">
        Saving replaces the full week. Confirmed bookings that fall outside the new hours are listed
        for review and are never cancelled automatically.
      </div>
    </Card>
  );
}

/** Adds minutes to "HH:mm", capped at 23:59. */
function addMinutesClock(hhmm: string, minutes: number): string {
  const total = Math.min(toMinutes(hhmm) + minutes, 23 * 60 + 59);
  const h = Math.floor(total / 60).toString().padStart(2, '0');
  const m = (total % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}
