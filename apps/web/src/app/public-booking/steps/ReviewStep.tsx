import { ArrowLeft, CalendarCheck } from 'lucide-react';
import type { PublicDoctor, PublicSlot } from '@medislot/shared';
import { Alert, Button } from '../../../shared/components';
import { formatDateLong, formatMoney, type PatientDetails } from '../booking-utils';

interface ReviewStepProps {
  clinicName: string;
  currency: string;
  doctor: PublicDoctor;
  date: string;
  slot: PublicSlot;
  patient: PatientDetails;
  submitting: boolean;
  error: string | null;
  onConfirm: () => void;
  onBack: () => void;
  onEdit: (step: 'doctor' | 'date' | 'time' | 'details') => void;
}

function Row({ label, value, onEdit }: { label: string; value: string; onEdit?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <dt className="text-[12px] text-ink-muted">{label}</dt>
        <dd className="mt-0.5 break-words text-[14px] font-medium text-ink">{value}</dd>
      </div>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="shrink-0 rounded-[7px] px-2 py-1 text-[13px] font-medium text-primary hover:bg-primary-light"
        >
          Change
        </button>
      )}
    </div>
  );
}

export function ReviewStep({
  clinicName,
  currency,
  doctor,
  date,
  slot,
  patient,
  submitting,
  error,
  onConfirm,
  onBack,
  onEdit,
}: ReviewStepProps) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-[18px] font-semibold text-ink">Review your booking</h2>
        <p className="mt-1 text-[14px] text-ink-secondary">Check the details, then confirm.</p>
      </div>

      <dl className="divide-y divide-border rounded-[10px] border border-border bg-surface px-4">
        <Row label="Clinic" value={clinicName} />
        <Row label="Doctor" value={`${doctor.fullName} · ${doctor.specialty}`} onEdit={() => onEdit('doctor')} />
        <Row label="Date" value={formatDateLong(date)} onEdit={() => onEdit('date')} />
        <Row label="Time" value={`${slot.startTime} – ${slot.endTime}`} onEdit={() => onEdit('time')} />
        <Row label="Patient" value={patient.fullName} onEdit={() => onEdit('details')} />
        <Row label="Phone" value={patient.phone} onEdit={() => onEdit('details')} />
        {patient.email.trim() && <Row label="Email" value={patient.email.trim()} onEdit={() => onEdit('details')} />}
        {patient.visitNotes.trim() && (
          <Row label="Note for the doctor" value={patient.visitNotes.trim()} onEdit={() => onEdit('details')} />
        )}
        {doctor.consultationFee > 0 && (
          <Row label="Consultation fee" value={formatMoney(doctor.consultationFee, currency)} />
        )}
      </dl>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="ghost"
          size="lg"
          onClick={onBack}
          disabled={submitting}
          leftIcon={<ArrowLeft size={16} aria-hidden="true" />}
        >
          Back
        </Button>
        <Button
          size="lg"
          loading={submitting}
          onClick={onConfirm}
          leftIcon={<CalendarCheck size={16} aria-hidden="true" />}
          className="w-full sm:w-auto"
        >
          {submitting ? 'Confirming…' : 'Confirm booking'}
        </Button>
      </div>
    </div>
  );
}
