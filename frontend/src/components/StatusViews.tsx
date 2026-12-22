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
    <div className="editorial-card flex flex-col items-center justify-center px-6 py-16 text-center">
      <div
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-white/10"
        style={{ backgroundColor: 'rgba(225, 6, 0, 0.12)' }}
      >
        <Loader2
          className="h-5 w-5 animate-spin"
          style={{ color: 'var(--accent-primary)' }}
        />
      </div>
      <p className="text-sm font-semibold text-white">{title}</p>
      {subtitle && (
        <p className="mt-1.5 max-w-md text-xs text-zinc-400">{subtitle}</p>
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
      className="editorial-card flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center"
      style={{
        borderColor: 'rgba(239, 68, 68, 0.3)',
        background:
          'linear-gradient(160deg, rgba(35, 14, 16, 0.85), rgba(14, 10, 12, 0.94))',
      }}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0"
          style={{ color: 'var(--status-negative)' }}
        />
        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <p className="mt-1 text-xs text-zinc-400">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-pill-primary inline-flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-xs"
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
      <div className="h-1.5 w-full min-w-[56px] overflow-hidden rounded-full bg-white/[0.08]">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.max(pct, pct > 0.2 ? 2 : 0)}%`,
            backgroundColor: color,
          }}
        />
      </div>
      {showPct && (
        <span className="mono-num w-12 text-right text-xs font-medium text-white">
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
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
      style={{
        backgroundColor: positive
          ? 'rgba(34, 197, 94, 0.12)'
          : 'rgba(239, 68, 68, 0.12)',
        color: positive ? 'var(--status-positive)' : 'var(--status-negative)',
        border: `1px solid ${
          positive ? 'rgba(34, 197, 94, 0.24)' : 'rgba(239, 68, 68, 0.24)'
        }`,
      }}
      title={`${factor.label} (${factor.feature}): ${formattedImpact}`}
    >
      <span className="max-w-[140px] truncate">{factor.label}</span>
      <span className="mono-num font-semibold">{formattedImpact}</span>
    </span>
  );
}
