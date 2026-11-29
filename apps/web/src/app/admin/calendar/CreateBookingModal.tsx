import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { bookingsApi, calendarApi, getApiErrorMessage } from 'api';
import type { CalendarFreeBlock, CalendarRangeDoctor, CalendarResponse } from 'types';
import { Alert, Button, Input, Modal } from 'shared/components';

interface CreateBookingModalProps {
  open: boolean;
  initialDate: string;
  initialDoctorId?: string;
  today: string;
  doctors: CalendarRangeDoctor[];
  onClose: () => void;
  onCreated: () => void;
}

/** Modal for clinic admins to create a walk-in or phone booking right from the Master Calendar. */
export function CreateBookingModal({
  open,
  initialDate,
  initialDoctorId,
  today,
  doctors,
  onClose,
  onCreated,
}: CreateBookingModalProps) {
  const activeDoctors = useMemo(() => doctors.filter((d) => d.isActive), [doctors]);

  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(initialDate);
  const [startTime, setStartTime] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [source, setSource] = useState<'admin' | 'walk_in'>('walk_in');
  const [visitNotes, setVisitNotes] = useState('');

  const [dayData, setDayData] = useState<CalendarResponse | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset form whenever the modal opens with a new initial date/doctor.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      const safeDate = initialDate < today ? today : initialDate;
      const defaultDoc =
        (initialDoctorId && activeDoctors.some((d) => d.id === initialDoctorId)
          ? initialDoctorId
          : activeDoctors[0]?.id) ?? '';
      setDate(safeDate);
      setDoctorId(defaultDoc);
      setStartTime('');
      setPatientName('');
      setPatientPhone('');
      setPatientEmail('');
      setSource('walk_in');
      setVisitNotes('');
      setError(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [open, initialDate, initialDoctorId, today, activeDoctors]);

  // Fetch open slots whenever the selected date changes while modal is open.
  useEffect(() => {
    if (!open || !date) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSlotsLoading(true);
      try {
        const res = await calendarApi.day(date);
        if (!cancelled) setDayData(res);
      } catch {
        if (!cancelled) setDayData(null);
      } finally {
        if (!cancelled) setSlotsLoading(false);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, date]);

  const freeSlots = useMemo<CalendarFreeBlock[]>(() => {
    if (!dayData || !doctorId) return [];
    const col = dayData.doctors.find((d) => d.doctor.id === doctorId);
    if (!col) return [];
    return col.blocks.filter((b): b is CalendarFreeBlock => b.kind === 'free');
  }, [dayData, doctorId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!doctorId) {
      setError('Please choose a doctor');
      return;
    }
    if (!startTime) {
      setError('Please pick an available time slot');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await bookingsApi.create({
        doctorId,
        date,
        startTime,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        patientEmail: patientEmail.trim() || undefined,
        source,
        visitNotes: visitNotes.trim() || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not create booking'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="New booking"
      description="Create a walk-in or phone appointment directly on the calendar."
      onClose={onClose}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}

        {activeDoctors.length === 0 ? (
          <Alert tone="warning">
            No active doctors available. Activate a doctor and set their weekly hours first.
          </Alert>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
                Doctor
                <select
                  required
                  value={doctorId}
                  onChange={(e) => {
                    setDoctorId(e.target.value);
                    setStartTime('');
                  }}
                  className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
                >
                  {activeDoctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} ({d.specialty})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
                Date
                <input
                  type="date"
                  required
                  min={today}
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) {
                      setDate(e.target.value);
                      setStartTime('');
                    }
                  }}
                  className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            {/* Available slot picker */}
            <div>
              <span className="block text-[13px] font-medium text-ink">
                Available time slots
              </span>
              {slotsLoading ? (
                <p className="mt-2 text-[13px] text-ink-muted">Checking open slots...</p>
              ) : freeSlots.length === 0 ? (
                <p className="mt-2 rounded-[8px] border border-border bg-surface-subtle px-3 py-2.5 text-[13px] text-ink-muted">
                  No open slots for this doctor on {date}. Try another date or doctor.
                </p>
              ) : (
                <div className="mt-2 flex max-h-[136px] flex-wrap gap-1.5 overflow-y-auto rounded-[8px] border border-border bg-surface-subtle/40 p-2">
                  {freeSlots.map((slot) => {
                    const active = startTime === slot.startTime;
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        onClick={() => setStartTime(slot.startTime)}
                        className={`rounded-[6px] border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                          active
                            ? 'border-primary bg-primary text-white'
                            : 'border-border-strong bg-surface text-ink hover:border-primary hover:text-primary'
                        }`}
                      >
                        {slot.startTime}–{slot.endTime}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Patient full name"
                required
                placeholder="e.g. Sita Rai"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
              />
              <Input
                label="Phone number"
                required
                placeholder="e.g. +9779800000001"
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Email (optional)"
                type="email"
                placeholder="patient@example.com"
                value={patientEmail}
                onChange={(e) => setPatientEmail(e.target.value)}
              />
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
                Booking type
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as 'admin' | 'walk_in')}
                  className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
                >
                  <option value="walk_in">Walk-in</option>
                  <option value="admin">Phone / Front desk</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
              Visit notes (optional)
              <textarea
                rows={2}
                maxLength={1000}
                placeholder="Reason for visit or quick notes"
                value={visitNotes}
                onChange={(e) => setVisitNotes(e.target.value)}
                className="rounded-[7px] border border-border-strong bg-surface px-3 py-2 text-[14px] text-ink focus:border-primary focus:outline-none"
              />
            </label>
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="outline" size="sm" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            loading={submitting}
            disabled={activeDoctors.length === 0 || !startTime}
          >
            Create booking
          </Button>
        </div>
      </form>
    </Modal>
  );
}
