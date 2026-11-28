import { useMemo, useState } from 'react';
import { Search, Stethoscope } from 'lucide-react';
import type { PublicDoctor } from '@medislot/shared';
import { EmptyState, Input, SelectableCard } from '../../../shared/components';
import { formatMoney } from '../booking-utils';

interface DoctorStepProps {
  doctors: PublicDoctor[];
  currency: string;
  selectedId: string | null;
  onSelect: (doctor: PublicDoctor) => void;
}

const GENERAL = 'General';

export function DoctorStep({ doctors, currency, selectedId, onSelect }: DoctorStepProps) {
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? doctors.filter((d) =>
          [d.fullName, d.specialty, d.department?.name ?? ''].some((v) => v.toLowerCase().includes(q)),
        )
      : doctors;

    const byDepartment = new Map<string, PublicDoctor[]>();
    for (const doctor of filtered) {
      const key = doctor.department?.name ?? GENERAL;
      byDepartment.set(key, [...(byDepartment.get(key) ?? []), doctor]);
    }
    return [...byDepartment.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [doctors, query]);

  if (doctors.length === 0) {
    return (
      <EmptyState icon={<Stethoscope size={28} aria-hidden="true" />} title="No doctors are accepting bookings">
        Please call the clinic to arrange an appointment.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-[18px] font-semibold text-ink">Choose a doctor</h2>
        <p className="mt-1 text-[14px] text-ink-secondary">Pick who you would like to see.</p>
      </div>

      <Input
        type="search"
        label="Search doctors"
        placeholder="Name, specialty or department"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        leftIcon={<Search size={16} />}
        autoComplete="off"
      />

      {groups.length === 0 && (
        <EmptyState title="No doctors match your search">Try a different name or specialty.</EmptyState>
      )}

      {groups.map(([department, list]) => (
        <section key={department} aria-labelledby={`dept-${department}`} className="flex flex-col gap-2">
          <h3 id={`dept-${department}`} className="text-[12px] font-medium uppercase tracking-wide text-ink-muted">
            {department}
          </h3>
          <ul className="flex flex-col gap-2">
            {list.map((doctor) => (
              <li key={doctor.id}>
                <SelectableCard selected={doctor.id === selectedId} onClick={() => onSelect(doctor)}>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-medium text-ink">{doctor.fullName}</span>
                    <span className="text-[13px] text-ink-secondary">{doctor.specialty}</span>
                    <span className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-ink-muted">
                      {doctor.experienceYears !== null && <span>{doctor.experienceYears} yrs experience</span>}
                      {doctor.consultationFee > 0 && (
                        <span>Fee {formatMoney(doctor.consultationFee, currency)}</span>
                      )}
                      <span>{doctor.slotDurationMinutes} min visits</span>
                    </span>
                  </span>
                </SelectableCard>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
