import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarX, RefreshCw } from 'lucide-react';
import type { PublicDoctor, PublicSlot } from '@medislot/shared';
import { Alert, Button, EmptyState } from '../../../shared/components';
import { publicApi, getHttpStatus } from '../../../api/public';
import { formatDateLong } from '../booking-utils';
import { getApiErrorMessage } from '../../../api';

interface TimeStepProps {
  slug: string;
  doctor: PublicDoctor;
  date: string;
  selectedStartTime: string | null;
  notice: string | null;
  onSelect: (slot: PublicSlot) => void;
  onBack: () => void;
}

type SlotState =
  | { status: 'loading' }
  | { status: 'ready'; slots: PublicSlot[] }
  | { status: 'error'; message: string };

export function TimeStep({ slug, doctor, date, selectedStartTime, notice, onSelect, onBack }: TimeStepProps) {
  const [state, setState] = useState<SlotState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // Fetch is keyed on the inputs. The step is remounted when the doctor or date changes.
  useEffect(() => {
    let cancelled = false;
    publicApi
      .getSlots(slug, doctor.id, date)
      .then((res) => {
        if (!cancelled) setState({ status: 'ready', slots: res.slots });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          getHttpStatus(err) === 429
            ? 'Too many requests. Please wait a minute and try again.'
            : getApiErrorMessage(err, 'We could not load the times. Please try again.');
        setState({ status: 'error', message });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, doctor.id, date, attempt]);

  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-[18px] font-semibold text-ink">Choose a time</h2>
        <p className="mt-1 text-[14px] text-ink-secondary">
          {doctor.fullName} · {formatDateLong(date)}
        </p>
      </div>

      {notice && <Alert tone="warning">{notice}</Alert>}

      {state.status === 'loading' && (
        <p className="text-[14px] text-ink-secondary" role="status">
          Loading available times…
        </p>
      )}

      {state.status === 'error' && (
        <div className="flex flex-col items-start gap-3">
          <Alert tone="danger">{state.message}</Alert>
          <Button variant="outline" onClick={retry} leftIcon={<RefreshCw size={16} aria-hidden="true" />}>
            Try again
          </Button>
        </div>
      )}

      {state.status === 'ready' && state.slots.length === 0 && (
        <EmptyState icon={<CalendarX size={28} aria-hidden="true" />} title="No times left on this day">
          Please choose another date, or call the clinic for urgent appointments.
        </EmptyState>
      )}

      {state.status === 'ready' && state.slots.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {state.slots.map((slot) => {
            const selected = slot.startTime === selectedStartTime;
            return (
              <li key={slot.startTime}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(slot)}
                  className={`min-h-[44px] w-full rounded-[7px] border px-2 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    selected
                      ? 'border-primary bg-primary text-white'
                      : 'border-border-strong bg-surface text-ink hover:border-primary hover:bg-primary-light'
                  }`}
                >
                  {slot.startTime}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div>
        <Button variant="ghost" size="lg" onClick={onBack} leftIcon={<ArrowLeft size={16} aria-hidden="true" />}>
          Back
        </Button>
      </div>
    </div>
  );
}
