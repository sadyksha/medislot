import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { Alert, Button, EmptyState, ProgressSteps } from '../../shared/components';
import type {
  CreatePublicBookingRequest,
  PublicBookingConfirmation,
  PublicClinicInfo,
  PublicDoctor,
  PublicSlot,
} from '@medislot/shared';
import { getApiErrorMessage } from '../../api';
import { getHttpStatus, publicApi } from '../../api/public';
import { PublicHeader } from './PublicHeader';
import { ConfirmationView } from './ConfirmationView';
import { ManageByReferencePanel } from './ManageByReferencePanel';
import { AssistantWidget } from './AssistantWidget';
import { DoctorStep } from './steps/DoctorStep';
import { DateStep } from './steps/DateStep';
import { TimeStep } from './steps/TimeStep';
import { DetailsStep } from './steps/DetailsStep';
import { ReviewStep } from './steps/ReviewStep';
import { EMPTY_PATIENT, newIdempotencyKey, type PatientDetails } from './booking-utils';

const STEPS = ['Doctor', 'Date', 'Time', 'Details', 'Review'];
const STEP_INDEX = { doctor: 0, date: 1, time: 2, details: 3, review: 4 } as const;

type PageStatus = 'loading' | 'ready' | 'missing' | 'error';

export function PublicBookingPage() {
  const { slug = '', doctorSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'manage' ? 'manage' : 'book';
  const initialRef = searchParams.get('ref') ?? '';

  const openTab = (tab: 'book' | 'manage', ref?: string) => {
    const next = new URLSearchParams();
    if (tab === 'manage') next.set('tab', 'manage');
    if (ref) next.set('ref', ref);
    setSearchParams(next, { replace: true });
  };

  const [status, setStatus] = useState<PageStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState<PublicClinicInfo | null>(null);
  const [doctors, setDoctors] = useState<PublicDoctor[]>([]);

  const [step, setStep] = useState<number>(STEP_INDEX.doctor);
  const [doctor, setDoctor] = useState<PublicDoctor | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const [patient, setPatient] = useState<PatientDetails>(EMPTY_PATIENT);

  const [preselectMissing, setPreselectMissing] = useState(false);
  const [timeNotice, setTimeNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PublicBookingConfirmation | null>(null);

  // Idempotency key is reused only for true retries of the same payload. A changed booking gets a new key,
  // so the server never replays an earlier booking for a different slot or patient.
  const keyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([publicApi.getInfo(slug), publicApi.listDoctors(slug)])
      .then(([clinic, list]) => {
        if (cancelled) return;
        setInfo(clinic);
        setDoctors(list);
        setStatus('ready');
        if (doctorSlug) {
          const match = list.find((d) => d.slug === doctorSlug);
          if (match) {
            setDoctor(match);
            setStep(STEP_INDEX.date);
          } else {
            setPreselectMissing(true);
          }
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus(getHttpStatus(err) === 404 ? 'missing' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [slug, doctorSlug, attempt]);

  useEffect(() => {
    if (info) document.title = `Book an appointment · ${info.name}`;
  }, [info]);

  const goTo = (target: number) => {
    setSubmitError(null);
    setStep(target);
    // On mobile, a step opened from a card lower on the screen would otherwise start mid-page.
    window.scrollTo({ top: 0 });
  };

  const selectDoctor = (picked: PublicDoctor) => {
    setDoctor(picked);
    setDate(null);
    setSlot(null);
    setTimeNotice(null);
    setPreselectMissing(false);
    goTo(STEP_INDEX.date);
  };

  const selectDate = (picked: string) => {
    setDate(picked);
    setSlot(null);
    setTimeNotice(null);
    goTo(STEP_INDEX.time);
  };

  const selectSlot = (picked: PublicSlot) => {
    setSlot(picked);
    setTimeNotice(null);
    goTo(STEP_INDEX.details);
  };

  const editFromReview = (target: 'doctor' | 'date' | 'time' | 'details') => goTo(STEP_INDEX[target]);

  const confirm = () => {
    if (!doctor || !date || !slot) return;

    const body: Omit<CreatePublicBookingRequest, 'idempotencyKey'> = {
      doctorId: doctor.id,
      date,
      startTime: slot.startTime,
      patient: {
        fullName: patient.fullName.trim(),
        phone: patient.phone.trim(),
        email: patient.email.trim(),
      },
      ...(patient.visitNotes.trim() ? { visitNotes: patient.visitNotes.trim() } : {}),
    };

    const fingerprint = JSON.stringify(body);
    const keyed =
      keyRef.current && keyRef.current.fingerprint === fingerprint
        ? keyRef.current
        : { fingerprint, key: newIdempotencyKey() };
    keyRef.current = keyed;

    setSubmitting(true);
    setSubmitError(null);
    publicApi
      .createBooking(slug, { ...body, idempotencyKey: keyed.key })
      .then((res) => {
        setConfirmation(res);
        window.scrollTo({ top: 0 });
      })
      .catch((err: unknown) => {
        const code = getHttpStatus(err);
        if (code === 409) {
          // Slot was taken between loading and confirming. Send the patient back to choose again.
          setSlot(null);
          setTimeNotice('That time was just booked by someone else. Please choose another time.');
          setStep(STEP_INDEX.time);
        } else if (code === 429) {
          setSubmitError('Too many attempts. Please wait a minute and try again.');
        } else {
          setSubmitError(getApiErrorMessage(err, 'We could not confirm your booking. Please try again.'));
        }
      })
      .finally(() => setSubmitting(false));
  };

  const bookAnother = () => {
    keyRef.current = null;
    setConfirmation(null);
    setPatient(EMPTY_PATIENT);
    setSlot(null);
    setDate(null);
    setTimeNotice(null);
    setSubmitError(null);
    const preselected = doctorSlug ? doctors.find((d) => d.slug === doctorSlug) ?? null : null;
    setDoctor(preselected);
    setStep(preselected ? STEP_INDEX.date : STEP_INDEX.doctor);
  };

  if (status === 'loading') {
    return (
      <Shell>
        <p className="py-16 text-center text-[14px] text-ink-secondary" role="status">
          Loading booking page…
        </p>
      </Shell>
    );
  }

  if (status === 'missing') {
    return (
      <Shell>
        <EmptyState icon={<SearchX size={28} aria-hidden="true" />} title="This booking page is not available">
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
          <Button variant="outline" onClick={() => { setStatus('loading'); setAttempt((n) => n + 1); }}>
            Try again
          </Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell info={info}>
      <div
        role="tablist"
        aria-label="Booking actions"
        className="mb-6 grid grid-cols-2 rounded-[10px] border border-border bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'book'}
          onClick={() => openTab('book')}
          className={`rounded-[7px] px-3 py-2 text-[14px] font-medium transition ${
            activeTab === 'book'
              ? 'bg-primary text-white shadow-xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Book appointment
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'manage'}
          onClick={() => openTab('manage')}
          className={`rounded-[7px] px-3 py-2 text-[14px] font-medium transition ${
            activeTab === 'manage'
              ? 'bg-primary text-white shadow-xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          Manage booking
        </button>
      </div>

      {activeTab === 'manage' ? (
        <ManageByReferencePanel slug={slug} info={info} initialReference={initialRef} />
      ) : confirmation ? (
        <ConfirmationView
          booking={confirmation}
          clinicPhone={info.phone}
          onBookAnother={bookAnother}
          onManageBooking={(ref) => openTab('manage', ref)}
        />
      ) : (
        <>
          <ProgressSteps steps={STEPS} current={step} />

          <div className="mt-6">
            {preselectMissing && (
              <div className="mb-5">
                <Alert tone="warning">
                  We could not find that doctor. Choose one from the list below.
                </Alert>
              </div>
            )}

            {step === STEP_INDEX.doctor && (
              <DoctorStep
                doctors={doctors}
                currency={info.currency}
                selectedId={doctor?.id ?? null}
                onSelect={selectDoctor}
              />
            )}

            {step === STEP_INDEX.date && doctor && (
              <DateStep
                timezone={info.timezone}
                workingDays={info.workingDays}
                selectedDate={date}
                onSelect={selectDate}
                onBack={() => goTo(STEP_INDEX.doctor)}
              />
            )}

            {step === STEP_INDEX.time && doctor && date && (
              <TimeStep
                key={`${doctor.id}-${date}`}
                slug={slug}
                doctor={doctor}
                date={date}
                selectedStartTime={slot?.startTime ?? null}
                notice={timeNotice}
                onSelect={selectSlot}
                onBack={() => goTo(STEP_INDEX.date)}
              />
            )}

            {step === STEP_INDEX.details && (
              <DetailsStep
                value={patient}
                onChange={setPatient}
                onBack={() => goTo(STEP_INDEX.time)}
                onNext={() => goTo(STEP_INDEX.review)}
              />
            )}

            {step === STEP_INDEX.review && doctor && date && slot && (
              <ReviewStep
                clinicName={info.name}
                currency={info.currency}
                doctor={doctor}
                date={date}
                slot={slot}
                patient={patient}
                submitting={submitting}
                error={submitError}
                onConfirm={confirm}
                onBack={() => goTo(STEP_INDEX.details)}
                onEdit={editFromReview}
              />
            )}
          </div>
        </>
      )}
      <AssistantWidget slug={slug} info={info} />
    </Shell>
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
