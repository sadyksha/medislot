import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

type AlertTone = 'success' | 'warning' | 'danger' | 'info';

const TONE: Record<AlertTone, { box: string; icon: typeof Info }> = {
  success: { box: 'border-success/20 bg-success-bg text-success', icon: CheckCircle2 },
  warning: { box: 'border-warning/30 bg-warning-bg text-warning', icon: AlertTriangle },
  danger: { box: 'border-danger/20 bg-danger-bg text-danger', icon: XCircle },
  info: { box: 'border-info/20 bg-info-bg text-info', icon: Info },
};

/** Inline status message. Uses semantic colors so the tone matches the actual state. */
export function Alert({ tone = 'info', children }: { tone?: AlertTone; children: ReactNode }) {
  const { box, icon: Icon } = TONE[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`flex gap-2.5 rounded-[7px] border px-4 py-3 text-[14px] ${box}`}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 text-ink">{children}</div>
    </div>
  );
}
