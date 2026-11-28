import type { ReactNode } from 'react';

/** Shown when a list or time range has nothing to display. Always explains what to do next. */
export function EmptyState({
  icon,
  title,
  children,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[10px] border border-dashed border-border-strong bg-surface px-6 py-10 text-center">
      {icon && <div className="text-ink-muted">{icon}</div>}
      <p className="text-[15px] font-medium text-ink">{title}</p>
      {children && <div className="max-w-sm text-[13px] text-ink-secondary">{children}</div>}
    </div>
  );
}
