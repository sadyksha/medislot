interface MediSlotLogoProps {
  inverted?: boolean;
  compact?: boolean;
}

/**
 * MediSlot brand mark: a restrained appointment-slot calendar glyph paired with a clean wordmark.
 */
export function MediSlotLogo({ inverted = false, compact = false }: MediSlotLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] ${
          inverted
            ? 'bg-white/15 text-white ring-1 ring-white/25'
            : 'bg-primary text-white'
        }`}
        aria-hidden
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect
            x="3.5"
            y="5"
            width="17"
            height="15.5"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.9"
          />
          <path
            d="M8 3.25V6.5M16 3.25V6.5M3.5 9.75H20.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <rect x="7.5" y="13" width="4" height="3.5" rx="1" fill="currentColor" />
          <path
            d="M14 14.75H16.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {!compact && (
        <span
          className={`text-[17px] font-semibold tracking-[-0.02em] ${
            inverted ? 'text-white' : 'text-ink'
          }`}
        >
          MediSlot
        </span>
      )}
    </div>
  );
}
