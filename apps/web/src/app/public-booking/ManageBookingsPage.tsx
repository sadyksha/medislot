import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Mail, SearchX } from 'lucide-react';
import type { PublicClinicInfo } from '@medislot/shared';
import { Alert, Button, EmptyState, Input } from '../../shared/components';
import { downloadBookingSlipPdf } from '../../lib/pdf';
import { getApiErrorMessage } from '../../api';
import { getHttpStatus, publicApi, type LookupBooking, type PatientBookingLookup } from '../../api/public';
import { PublicHeader } from './PublicHeader';
import { EMAIL_RE, formatDateLong } from './booking-utils';

type PageStatus = 'loading' | 'ready' | 'missing' | 'error';
type Step = 'email' | 'code' | 'results';

const STATUS_LABELS: Record<string, string> = {
  confirmed: 'Confirmed',
  arrived: 'Arrived',
  in_session: 'In progress',
  completed: 'Completed',
  no_show: 'Missed',
  cancelled: 'Cancelled',
};

/** Friendly message for a failed request. A 429 means the global limit was hit. */
function failureMessage(err: unknown, fallback: string): string {
  if (getHttpStatus(err) === 429) return 'Too many attempts. Please wait a minute and try again.';
  return getApiErrorMessage(err, fallback);
}

/**
 * Lets a patient find their bookings: enter the email they booked with, then the 6-digit code
 * we email them. Changing or cancelling a booking is done by calling the clinic for now.
 */
export function ManageBookingsPage() {
  const { slug = '' } = useParams();

  const [status, setStatus] = useState<PageStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState<PublicClinicInfo | null>(null);

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PatientBookingLookup | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    publicApi
      .getInfo(slug)
      .then((clinic) => {
        if (cancelled) return;
        setInfo(clinic);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus(getHttpStatus(err) === 404 ? 'missing' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [slug, attempt]);

  useEffect(() => {
    if (info) document.title = `Find your booking · ${info.name}`;
  }, [info]);

  // Move focus to the new step's heading so screen reader users hear the change.
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const sendCode = (address: string) => {
    setBusy(true);
    setEmailError(null);
    return publicApi
      .requestLookupCode(slug, address)
      .then(() => {
        setEmail(address);
        setCode('');
        setCodeError(null);
        setNotice(
          'If this email has a booking with the clinic, we have sent a 6-digit code. It expires in 10 minutes.',
        );
        setStep('code');
      })
      .catch((err: unknown) => setEmailError(failureMessage(err, 'We could not send a code. Please try again.')))
      .finally(() => setBusy(false));
  };

  const submitEmail = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (!EMAIL_RE.test(address)) {
      setEmailError('Enter a valid email address.');
      e.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    void sendCode(address);
  };

  const submitCode = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const digits = code.trim();
    if (!/^\d{6}$/.test(digits)) {
      setCodeError('Enter the 6-digit code from the email.');
      e.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    setCodeError(null);
    publicApi
      .verifyLookupCode(slug, email, digits)
      .then((res) => {
        setResult(res);
        setStep('results');
      })
      .catch((err: unknown) =>
        setCodeError(failureMessage(err, 'That code is incorrect or has expired. Request a new code and try again.')),
      )
      .finally(() => setBusy(false));
  };

  const startAgain = () => {
    setStep('email');
    setCode('');
    setCodeError(null);
    setNotice(null);
    setResult(null);
  };

  if (status === 'loading') {
    return (
      <Shell>
        <p className="py-16 text-center text-[14px] text-ink-secondary" role="status">
          Loading…
        </p>
      </Shell>
    );
  }

  if (status === 'missing') {
    return (
      <Shell>
        <EmptyState icon={<SearchX size={28} aria-hidden="true" />} title="This page is not available">
          Check the link you were given, or contact the clinic for help.
        </EmptyState>
      </Shell>
    );
  }

  if (status === 'error' || !info) {
    return (
      <Shell>
        <div className="flex flex-col items-start gap-3">
          <Alert tone="danger">We could not load this page. Check your connection and try again.</Alert>
          <Button
            variant="outline"
            onClick={() => {
              setStatus('loading');
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell info={info}>
      {step === 'email' && (
        <form onSubmit={submitEmail} noValidate className="flex flex-col gap-5">
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="text-[18px] font-semibold text-ink focus:outline-none">
              Find your booking
            </h2>
            <p className="mt-1 text-[14px] text-ink-secondary">
              Enter the email you used when you booked. We will send you a code to confirm it is you.
            </p>
          </div>

          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            leftIcon={<Mail size={16} aria-hidden="true" />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={emailError ?? undefined}
          />

          <div>
            <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">
              Send code
            </Button>
          </div>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={submitCode} noValidate className="flex flex-col gap-5">
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="text-[18px] font-semibold text-ink focus:outline-none">
              Enter your code
            </h2>
            <p className="mt-1 text-[14px] text-ink-secondary">{notice}</p>
          </div>

          {emailError && <Alert tone="danger">{emailError}</Alert>}

          <Input
            label="6-digit code"
            name="code"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            error={codeError ?? undefined}
            className="tracking-[0.3em] tabular-nums"
          />

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Button
              variant="ghost"
              size="lg"
              onClick={startAgain}
              leftIcon={<ArrowLeft size={16} aria-hidden="true" />}
            >
              Use a different email
            </Button>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button variant="outline" size="lg" onClick={() => void sendCode(email)} disabled={busy}>
                Send a new code
              </Button>
              <Button type="submit" size="lg" loading={busy}>
                View my bookings
              </Button>
            </div>
          </div>
        </form>
      )}

      {step === 'results' && result && (
        <ResultsView result={result} email={email} onStartAgain={startAgain} headingRef={headingRef} />
      )}
    </Shell>
  );
}

function ResultsView({
  result,
  email,
  onStartAgain,
  headingRef,
}: {
  result: PatientBookingLookup;
  email: string;
  onStartAgain: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const upcoming = result.bookings.filter((b) => !b.isPast);
  const past = result.bookings.filter((b) => b.isPast);
  const phone = result.clinic.phone;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="text-[18px] font-semibold text-ink focus:outline-none">
          Your bookings
        </h2>
        <p className="mt-1 text-[14px] text-ink-secondary">Showing bookings for {email}.</p>
      </div>

      {result.bookings.length === 0 && (
        <EmptyState icon={<SearchX size={28} aria-hidden="true" />} title="No bookings found">
          There are no bookings for this email at {result.clinic.name}.
        </EmptyState>
      )}

      {upcoming.length > 0 && <BookingGroup title="Upcoming" bookings={upcoming} />}
      {past.length > 0 && <BookingGroup title="Past" bookings={past} />}

      <Alert tone="info">
        <p>
          To reschedule or cancel a booking, call the clinic
          {phone ? (
            <>
              {' '}on{' '}
              <a href={`tel:${phone.replace(/\s+/g, '')}`} className="font-medium text-primary underline">
                {phone}
              </a>
            </>
          ) : (
            ' directly'
          )}{' '}
          and quote your reference.
        </p>
      </Alert>

      <div>
        <Button variant="outline" size="lg" onClick={onStartAgain}>
          Look up another email
        </Button>
      </div>
    </div>
  );
}

function BookingGroup({ title, bookings }: { title: string; bookings: LookupBooking[] }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide text-ink-muted">{title}</h3>
      <ul className="flex flex-col gap-3">
        {bookings.map((b) => (
          <li key={b.reference} className="rounded-[10px] border border-border bg-surface px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-ink">{formatDateLong(b.bookingDate)}</p>
                <p className="mt-0.5 text-[14px] text-ink-secondary">
                  {b.startTime} – {b.endTime}
                </p>
                <p className="mt-0.5 text-[13px] text-ink-secondary">
                  {b.doctor.fullName}
                  {b.doctor.specialty ? ` · ${b.doctor.specialty}` : ''}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                  b.status === 'cancelled' ? 'bg-bg text-ink-muted' : 'bg-primary-light text-primary'
                }`}
              >
                {STATUS_LABELS[b.status] ?? b.status.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[12px] text-ink-muted">
                Reference <span className="font-semibold tabular-nums tracking-wider text-ink">{b.reference}</span>
              </p>
              <button
                type="button"
                onClick={() =>
                  downloadBookingSlipPdf({
                    reference: b.reference,
                    clinicName: 'MediSlot Clinic',
                    doctorName: b.doctor.fullName,
                    doctorSpecialty: b.doctor.specialty,
                    date: b.bookingDate,
                    startTime: b.startTime,
                    endTime: b.endTime,
                    timezone: 'Clinic local',
                    status: b.status,
                  })
                }
                className="text-[12px] font-medium text-primary hover:underline"
              >
                Download PDF slip
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Shell({ info, children }: { info?: PublicClinicInfo; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-bg">
      {info && <PublicHeader info={info} />}
      <main className="mx-auto w-full max-w-[640px] px-5 pb-16 pt-6">{children}</main>
    </div>
  );
}
