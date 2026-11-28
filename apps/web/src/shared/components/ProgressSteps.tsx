import { Check } from 'lucide-react';

/** Step indicator for multi-step flows. Shows where the user is and what is done. */
export function ProgressSteps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <nav aria-label="Booking progress">
      <ol className="flex items-center gap-2">
        {steps.map((label, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={label} className="flex min-w-0 flex-1 items-center gap-2">
              <span
                aria-current={active ? 'step' : undefined}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-medium ${
                  done
                    ? 'bg-primary text-white'
                    : active
                      ? 'border-2 border-primary text-primary'
                      : 'border border-border-strong text-ink-muted'
                }`}
              >
                {done ? <Check size={14} aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={`hidden truncate text-[13px] sm:inline ${
                  active ? 'font-medium text-ink' : 'text-ink-muted'
                }`}
              >
                {label}
              </span>
              {index < steps.length - 1 && <span className="h-px flex-1 bg-border-strong" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-[13px] text-ink-secondary sm:hidden">
        Step {current + 1} of {steps.length}: <span className="font-medium text-ink">{steps[current]}</span>
      </p>
    </nav>
  );
}
