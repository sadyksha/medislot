import { useState, type FormEvent } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Button, Input } from '../../../shared/components';
import { MAX_NOTES_LENGTH, validateDetails, type PatientDetails, type PatientErrors } from '../booking-utils';

interface DetailsStepProps {
  value: PatientDetails;
  onChange: (value: PatientDetails) => void;
  onBack: () => void;
  onNext: () => void;
}

export function DetailsStep({ value, onChange, onBack, onNext }: DetailsStepProps) {
  const [errors, setErrors] = useState<PatientErrors>({});

  const set = (key: keyof PatientDetails) => (e: { target: { value: string } }) =>
    onChange({ ...value, [key]: e.target.value });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validateDetails(value);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      onNext();
      return;
    }
    // Move focus to the first invalid field so keyboard and screen reader users land on the problem.
    e.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div>
        <h2 className="text-[18px] font-semibold text-ink">Your details</h2>
        <p className="mt-1 text-[14px] text-ink-secondary">The clinic uses these to confirm your visit.</p>
      </div>

      <div className="flex flex-col gap-4">
        <Input
          label="Full name"
          name="fullName"
          autoComplete="name"
          required
          value={value.fullName}
          onChange={set('fullName')}
          error={errors.fullName}
        />
        <Input
          label="Phone number"
          name="phone"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          required
          value={value.phone}
          onChange={set('phone')}
          error={errors.phone}
          helperText="We will call or message this number about your visit."
        />
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={value.email}
          onChange={set('email')}
          error={errors.email}
          helperText="We email a code here so you can find your booking later."
        />
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="visitNotes" className="text-[13px] font-medium text-ink">
              Note for the doctor (optional)
            </label>
            <span className="text-[12px] tabular-nums text-ink-muted" aria-live="polite">
              {value.visitNotes.length}/{MAX_NOTES_LENGTH}
            </span>
          </div>
          <textarea
            id="visitNotes"
            name="visitNotes"
            rows={3}
            maxLength={MAX_NOTES_LENGTH}
            value={value.visitNotes}
            onChange={set('visitNotes')}
            aria-invalid={errors.visitNotes ? true : undefined}
            placeholder="For example: first visit, or reason for the appointment"
            className={`w-full rounded-[7px] border bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 ${
              errors.visitNotes ? 'border-danger' : 'border-border-strong'
            }`}
          />
          {errors.visitNotes && <p className="text-[12px] text-danger">{errors.visitNotes}</p>}
        </div>
      </div>

      <p className="flex gap-2 rounded-[7px] bg-bg px-3 py-2.5 text-[13px] text-ink-secondary">
        <ShieldCheck size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
        <span>Your details are shared only with this clinic, to manage your appointment.</span>
      </p>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" size="lg" onClick={onBack} leftIcon={<ArrowLeft size={16} aria-hidden="true" />}>
          Back
        </Button>
        <Button type="submit" size="lg" className="w-full sm:w-auto">
          Review booking
        </Button>
      </div>
    </form>
  );
}
