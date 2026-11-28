import { useMemo } from 'react';
import { ArrowLeft, CalendarX } from 'lucide-react';
import { Button, EmptyState } from '../../../shared/components';
import { addDaysIso, clinicToday, formatDateShort, weekdayOfIso } from '../booking-utils';

const LOOKAHEAD_DAYS = 21;

interface DateStepProps {
  timezone: string;
  workingDays: number[];
  selectedDate: string | null;
  onSelect: (date: string) => void;
  onBack: () => void;
}

export function DateStep({ timezone, workingDays, selectedDate, onSelect, onBack }: DateStepProps) {
  const openDates = useMemo(() => {
    const today = clinicToday(timezone);
    const days: string[] = [];
    for (let i = 0; i < LOOKAHEAD_DAYS; i++) {
      const iso = addDaysIso(today, i);
      if (workingDays.includes(weekdayOfIso(iso))) days.push(iso);
    }
    return { today, days };
  }, [timezone, workingDays]);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-[18px] font-semibold text-ink">Choose a date</h2>
        <p className="mt-1 text-[14px] text-ink-secondary">Dates shown are the clinic's open days.</p>
      </div>

      {openDates.days.length === 0 ? (
        <EmptyState icon={<CalendarX size={28} aria-hidden="true" />} title="No open dates in the next three weeks">
          Please call the clinic to check availability.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {openDates.days.map((iso) => {
            const { weekday, dayMonth } = formatDateShort(iso);
            const selected = iso === selectedDate;
            return (
              <li key={iso}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(iso)}
                  className={`flex min-h-[64px] w-full flex-col items-center justify-center rounded-[10px] border px-2 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    selected
                      ? 'border-primary bg-primary-light'
                      : 'border-border bg-surface hover:border-border-strong hover:bg-surface-subtle'
                  }`}
                >
                  <span className="text-[12px] text-ink-muted">{iso === openDates.today ? 'Today' : weekday}</span>
                  <span className="text-[15px] font-medium text-ink">{dayMonth}</span>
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
