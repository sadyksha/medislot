import type { ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * A large, selectable option (doctor, date, time). Full-width touch target with a clear
 * selected state. Used where a list of choices is shown to patients.
 */
export function SelectableCard({
  selected = false,
  disabled = false,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      className={`min-h-[44px] w-full rounded-[10px] border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55 ${
        selected
          ? 'border-primary bg-primary-light'
          : 'border-border bg-surface hover:border-border-strong hover:bg-surface-subtle'
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
