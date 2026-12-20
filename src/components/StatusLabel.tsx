import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { STATUS_META, type ObservationStatus } from '../types';

interface StatusLabelProps {
  status: ObservationStatus;
  compact?: boolean;
}

/**
 * Unboxed semantic status label pairing explicit Arabic text with an icon
 * (never hue-only and avoids heavy capsule badge clutter).
 */
export function StatusLabel({ status, compact = false }: StatusLabelProps) {
  const meta = STATUS_META[status];
  const Icon =
    status === 'approved'
      ? CheckCircle2
      : status === 'needs_edit'
        ? AlertCircle
        : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap shrink-0 ${meta.textClass} ${
        compact ? 'text-xs' : 'text-[13px]'
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
