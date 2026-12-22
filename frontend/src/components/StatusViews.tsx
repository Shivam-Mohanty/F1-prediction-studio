import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import type { PredictionFactor } from '../types/f1';

interface LoadingStateProps {
  title?: string;
  subtitle?: string;
}

export function LoadingState({
  title = 'Loading telemetry & model data...',
  subtitle,
}: LoadingStateProps) {
  return (
    <div className="pit-card flex flex-col items-center justify-center px-6 py-16 text-center">
      <div
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-full"
        style={{ backgroundColor: 'var(--accent-primary-soft)' }}
      >
        <Loader2
          className="h-6 w-6 animate-spin"
          style={{ color: 'var(--accent-primary)' }}
        />
      </div>
      <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      {subtitle && (
        <p className="mt-1.5 max-w-md text-xs text-[var(--text-secondary)]">
          {subtitle}
        </p>
      )}
    </div>
  );
}

interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorBanner({
  title = 'Data Unavailable',
  message,
  onRetry,
}: ErrorBannerProps) {
  return (
    <div
      className="pit-card flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center"
      style={{
        borderColor: 'rgba(239, 68, 68, 0.35)',
        backgroundColor: 'rgba(239, 68, 68, 0.08)',
      }}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0"
          style={{ color: 'var(--status-negative)' }}
        />
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

interface ProbabilityBarProps {
  value: number; // 0 to 1
  color: string;
  showPct?: boolean;
}

export function ProbabilityBar({
  value,
  color,
  showPct = true,
}: ProbabilityBarProps) {
  const clamped = Math.max(0, Math.min(1, value));
  const pct = clamped * 100;

  return (
    <div className="flex items-center gap-2.5">
      <div
        className="h-2 w-full min-w-[56px] overflow-hidden rounded-full"
        style={{ backgroundColor: 'rgba(255, 255, 255, 0.08)' }}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.max(pct, pct > 0.2 ? 2 : 0)}%`,
            backgroundColor: color,
          }}
        />
      </div>
      {showPct && (
        <span className="mono-num w-12 text-right text-xs font-medium text-[var(--text-primary)]">
          {pct.toFixed(1)}%
        </span>
      )}
    </div>
  );
}

interface FactorBadgeProps {
  factor: PredictionFactor;
}

export function FactorBadge({ factor }: FactorBadgeProps) {
  const positive = factor.impact >= 0;
  const formattedImpact = `${positive ? '+' : ''}${factor.impact.toFixed(2)}`;

  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
      style={{
        backgroundColor: positive
          ? 'var(--status-positive-soft)'
          : 'var(--status-negative-soft)',
        color: positive ? 'var(--status-positive)' : 'var(--status-negative)',
        border: `1px solid ${
          positive ? 'rgba(34, 197, 94, 0.25)' : 'rgba(239, 68, 68, 0.25)'
        }`,
      }}
      title={`${factor.label} (${factor.feature}): ${formattedImpact}`}
    >
      <span className="max-w-[140px] truncate">{factor.label}</span>
      <span className="mono-num font-semibold">{formattedImpact}</span>
    </span>
  );
}
