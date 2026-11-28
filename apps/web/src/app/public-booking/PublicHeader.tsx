import { MapPin, Phone } from 'lucide-react';
import type { PublicClinicInfo } from '@medislot/shared';

/** Patient-facing clinic header. Shows the clinic identity only, never admin navigation. */
export function PublicHeader({ info }: { info: PublicClinicInfo }) {
  const initial = info.name.trim().charAt(0).toUpperCase() || 'C';

  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex w-full max-w-[640px] items-center gap-3 px-5 py-4">
        <div
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-primary text-[18px] font-semibold text-white"
        >
          {initial}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-[16px] font-semibold text-ink">{info.name}</h1>
          <div className="mt-0.5 flex flex-col gap-0.5 text-[13px] text-ink-secondary sm:flex-row sm:gap-3">
            {info.address && (
              <span className="flex min-w-0 items-center gap-1">
                <MapPin size={13} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{info.address}</span>
              </span>
            )}
            {info.phone && (
              <a
                href={`tel:${info.phone.replace(/\s+/g, '')}`}
                className="flex items-center gap-1 text-ink-secondary hover:text-ink"
              >
                <Phone size={13} aria-hidden="true" className="shrink-0" />
                <span>{info.phone}</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
