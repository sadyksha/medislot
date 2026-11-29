import { useEffect, useRef } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PublicBookingConfirmation } from '@medislot/shared';
import { Alert, Button } from '../../shared/components';
import { downloadBookingSlipPdf } from '../../lib/pdf';
import { formatDateLong } from './booking-utils';

interface ConfirmationViewProps {
  booking: PublicBookingConfirmation;
  clinicPhone: string | null;
  onBookAnother: () => void;
  onManageBooking?: (reference: string) => void;
}

export function ConfirmationView({
  booking,
  clinicPhone,
  onBookAnother,
  onManageBooking,
}: ConfirmationViewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus to the result so screen reader users hear the outcome straight away.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="confirmation-title" className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <CheckCircle2 size={40} aria-hidden="true" className="text-success" />
        <h2
          id="confirmation-title"
          ref={headingRef}
          tabIndex={-1}
          className="text-[20px] font-semibold text-ink focus:outline-none"
        >
          {booking.replayed ? 'Your booking is already confirmed' : 'Your appointment is booked'}
        </h2>
        <p className="text-[14px] text-ink-secondary">Keep this reference for your records.</p>
        <p className="mt-1 rounded-[7px] bg-primary-light px-4 py-2 text-[18px] font-semibold tabular-nums tracking-wider text-primary">
          {booking.reference}
        </p>
      </div>

      <dl className="divide-y divide-border rounded-[10px] border border-border bg-surface px-4">
        <div className="py-3">
          <dt className="text-[12px] text-ink-muted">Clinic</dt>
          <dd className="mt-0.5 text-[14px] font-medium text-ink">{booking.clinic.name}</dd>
        </div>
        <div className="py-3">
          <dt className="text-[12px] text-ink-muted">Doctor</dt>
          <dd className="mt-0.5 text-[14px] font-medium text-ink">
            {booking.doctor.fullName} · {booking.doctor.specialty}
          </dd>
        </div>
        <div className="py-3">
          <dt className="text-[12px] text-ink-muted">Date and time</dt>
          <dd className="mt-0.5 text-[14px] font-medium text-ink">
            {formatDateLong(booking.date)}, {booking.startTime} – {booking.endTime}
          </dd>
        </div>
        {booking.patient && (
          <div className="py-3">
            <dt className="text-[12px] text-ink-muted">Patient</dt>
            <dd className="mt-0.5 text-[14px] font-medium text-ink">{booking.patient.fullName}</dd>
          </div>
        )}
      </dl>

      <Alert tone="info">
        <p>
          To reschedule or cancel, contact the clinic
          {clinicPhone ? (
            <>
              {' '}on{' '}
              <a href={`tel:${clinicPhone.replace(/\s+/g, '')}`} className="font-medium text-primary underline">
                {clinicPhone}
              </a>
            </>
          ) : (
            ' directly'
          )}{' '}
          and quote your reference.
        </p>
      </Alert>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          size="lg"
          leftIcon={<Download size={16} />}
          onClick={() =>
            downloadBookingSlipPdf({
              reference: booking.reference,
              clinicName: booking.clinic.name,
              clinicPhone,
              doctorName: booking.doctor.fullName,
              doctorSpecialty: booking.doctor.specialty,
              date: booking.date,
              startTime: booking.startTime,
              endTime: booking.endTime,
              timezone: booking.timezone,
              status: booking.status,
              patientName: booking.patient?.fullName ?? null,
              patientPhone: booking.patient?.phone ?? null,
              visitNotes: booking.visitNotes,
            })
          }
        >
          Download PDF slip
        </Button>
        <Button variant="outline" size="lg" onClick={onBookAnother}>
          Book another appointment
        </Button>
        {onManageBooking ? (
          <button
            type="button"
            onClick={() => onManageBooking(booking.reference)}
            className="text-center text-[14px] font-medium text-primary underline"
          >
            Reschedule or cancel
          </button>
        ) : (
          <Link
            to={`/${encodeURIComponent(booking.clinic.slug)}/book?tab=manage&ref=${encodeURIComponent(booking.reference)}`}
            className="text-center text-[14px] font-medium text-primary underline"
          >
            Reschedule or cancel
          </Link>
        )}
      </div>
    </section>
  );
}
