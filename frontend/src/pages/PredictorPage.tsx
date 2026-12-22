import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Flame,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { f1Api } from '../api/client';
import {
  ErrorBanner,
  FactorBadge,
  LoadingState,
  ProbabilityBar,
} from '../components/StatusViews';
import type { DriverPrediction, PredictionResponse, RaceSummary } from '../types/f1';
import { formatPct, getTeamColor } from '../utils/teamColors';

interface PredictorPageProps {
  season: number;
  round: number | null;
  raceSummary?: RaceSummary;
}

const PODIUM_META = [
  {
    rank: 1,
    label: 'PREDICTED WINNER',
    badge: 'P1',
    accent: 'var(--podium-gold)',
    ring: 'rgba(250, 204, 21, 0.35)',
  },
  {
    rank: 2,
    label: 'PREDICTED P2',
    badge: 'P2',
    accent: 'var(--podium-silver)',
    ring: 'rgba(203, 213, 225, 0.28)',
  },
  {
    rank: 3,
    label: 'PREDICTED P3',
    badge: 'P3',
    accent: 'var(--podium-bronze)',
    ring: 'rgba(217, 119, 6, 0.32)',
  },
];

export function PredictorPage({ season, round, raceSummary }: PredictorPageProps) {
  const [data, setData] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null);

  // What-If Simulator Controls
  const [wetRace, setWetRace] = useState(false);
  const [dnfMultiplier, setDnfMultiplier] = useState(1.0);
  const [gridOverrides, setGridOverrides] = useState<Record<string, number>>({});
  const [overrideDriver, setOverrideDriver] = useState<string>('');
  const [overrideGridPos, setOverrideGridPos] = useState<number>(15);

  const isSimulated =
    wetRace ||
    Math.abs(dnfMultiplier - 1.0) > 0.001 ||
    Object.keys(gridOverrides).length > 0;

  // Reset simulator controls when season or round changes
  useEffect(() => {
    setWetRace(false);
    setDnfMultiplier(1.0);
    setGridOverrides({});
    setOverrideDriver('');
    setExpandedDriverId(null);
  }, [season, round]);

  // Fetch baseline prediction when season/round changes
  const fetchBasePrediction = async (signal?: AbortSignal) => {
    if (!round) return;
    setLoading(true);
    setError(null);
    try {
      const res = await f1Api.getPrediction(season, round, signal);
      setData(res);
      if (res.predictions.length > 0) {
        setOverrideDriver((prev) => prev || res.predictions[0].driver_code);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError((err as Error).message || 'Failed to load race predictions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!round) return;
    const controller = new AbortController();
    fetchBasePrediction(controller.signal);
    return () => controller.abort();
  }, [season, round]);

  // Run What-If simulation whenever controls change (debounced slightly for slider)
  const simInitializedRef = useRef(false);
  useEffect(() => {
    if (!round) return;
    if (!simInitializedRef.current) {
      simInitializedRef.current = true;
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSimulating(true);
      setError(null);
      try {
        const res = isSimulated
          ? await f1Api.simulatePrediction(
              season,
              round,
              {
                wet_race: wetRace,
                dnf_risk_multiplier: dnfMultiplier,
                grid_overrides: gridOverrides,
              },
              controller.signal
            )
          : await f1Api.getPrediction(season, round, controller.signal);
        setData(res);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message || 'Simulation request failed.');
      } finally {
        setSimulating(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [wetRace, dnfMultiplier, gridOverrides, season, round]);

  const predictions = data?.predictions ?? [];
  const top3 = predictions.slice(0, 3);
  const hasActualResults = useMemo(
    () => predictions.some((p) => p.actual_position !== null),
    [predictions]
  );

  const handleAddOverride = () => {
    if (!overrideDriver) return;
    const clampedPos = Math.max(1, Math.min(22, Math.round(overrideGridPos)));
    setGridOverrides((prev) => ({
      ...prev,
      [overrideDriver]: clampedPos,
    }));
  };

  const handleRemoveOverride = (driverCode: string) => {
    setGridOverrides((prev) => {
      const next = { ...prev };
      delete next[driverCode];
      return next;
    });
  };

  const handleResetSimulation = () => {
    setWetRace(false);
    setDnfMultiplier(1.0);
    setGridOverrides({});
  };

  if (!round) {
    return (
      <LoadingState
        title="Select a Grand Prix"
        subtitle="Waiting for season calendar to load..."
      />
    );
  }

  if (loading && !data) {
    return (
      <LoadingState
        title="Computing Monte Carlo race probabilities..."
        subtitle="Running LightGBM + Monte Carlo simulation across all grid entries."
      />
    );
  }

  if (error && !data) {
    return (
      <ErrorBanner
        title="Prediction Engine Error"
        message={error}
        onRetry={() => fetchBasePrediction()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Race Context Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="mono-num rounded px-2 py-0.5 text-xs font-bold uppercase tracking-wider"
              style={{
                backgroundColor: 'var(--accent-primary-soft)',
                color: 'var(--accent-primary)',
                border: '1px solid var(--accent-primary-border)',
              }}
            >
              {season} • Round {round}
            </span>
            {isSimulated && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--status-warning-soft)',
                  color: 'var(--status-warning)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                }}
              >
                <Sparkles className="h-3 w-3" />
                SIMULATED SCENARIO
              </span>
            )}
            {simulating && (
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Recalculating...
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            {data?.race_name ?? raceSummary?.race_name ?? `Round ${round}`}
          </h2>
          <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
            {data?.circuit_name ?? raceSummary?.circuit_name}
            {data?.race_date ? ` • ${data.race_date}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span
            className="rounded-md px-2.5 py-1 font-medium"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {hasActualResults ? 'Completed Race (Backtest View)' : 'Pre-Race Forecast'}
          </span>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Predicted Podium Hero Cards */}
      <section aria-label="Predicted Podium">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {top3.map((driver, idx) => {
            const meta = PODIUM_META[idx];
            const teamColor = getTeamColor(driver.constructor_id, driver.constructor_name);
            const gridDelta =
              driver.grid != null ? driver.grid - driver.predicted_rank : null;

            return (
              <div
                key={driver.driver_id}
                className="pit-card relative overflow-hidden p-5 transition-colors hover:bg-[var(--bg-card-hover)]"
                style={{
                  borderColor: idx === 0 ? meta.ring : 'var(--border-subtle)',
                }}
              >
                {/* Team Color Top Stripe */}
                <div
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: teamColor }}
                />

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className="text-[11px] font-bold tracking-wider uppercase"
                      style={{ color: meta.accent }}
                    >
                      {meta.label}
                    </span>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="mono-num text-2xl font-extrabold text-[var(--text-primary)]">
                        {driver.driver_code}
                      </span>
                      <span className="truncate text-sm font-medium text-[var(--text-secondary)]">
                        {driver.driver_name}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: teamColor }}
                      />
                      <span>{driver.constructor_name}</span>
                    </div>
                  </div>

                  <div
                    className="mono-num flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: meta.accent,
                      border: `1px solid ${meta.ring}`,
                    }}
                  >
                    {meta.badge}
                  </div>
                </div>

                {/* Probability Metrics */}
                <div className="mt-5 grid grid-cols-3 gap-2 border-t pt-4">
                  <div>
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      Win Prob
                    </p>
                    <p
                      className="mono-num mt-0.5 text-lg font-bold"
                      style={{ color: idx === 0 ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                    >
                      {formatPct(driver.win_prob)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      Podium
                    </p>
                    <p className="mono-num mt-0.5 text-lg font-bold text-[var(--text-primary)]">
                      {formatPct(driver.podium_prob)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      Grid → Exp
                    </p>
                    <div className="mono-num mt-0.5 flex items-center gap-1 text-sm font-semibold text-[var(--text-primary)]">
                      <span>P{driver.grid ?? '—'}</span>
                      <span className="text-[var(--text-muted)]">→</span>
                      <span>{driver.expected_position.toFixed(1)}</span>
                    </div>
                    {gridDelta !== null && gridDelta !== 0 && (
                      <span
                        className="mono-num inline-flex items-center text-[11px] font-semibold"
                        style={{
                          color:
                            gridDelta > 0
                              ? 'var(--status-positive)'
                              : 'var(--status-negative)',
                        }}
                      >
                        {gridDelta > 0 ? (
                          <ArrowUpRight className="h-3 w-3" />
                        ) : (
                          <ArrowDownRight className="h-3 w-3" />
                        )}
                        {gridDelta > 0 ? `+${gridDelta}` : gridDelta}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive What-If Simulator Panel */}
      <section className="pit-card p-5" aria-label="What-If Race Simulator">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3.5">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-md"
              style={{ backgroundColor: 'var(--accent-primary-soft)' }}
            >
              <SlidersHorizontal
                className="h-4 w-4"
                style={{ color: 'var(--accent-primary)' }}
              />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                What-If Strategy &amp; Chaos Simulator
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Adjust track conditions, reliability chaos, or grid penalties to re-run live Monte Carlo odds.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetSimulation}
            disabled={!isSimulated}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-default)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Wet Race Toggle */}
          <div className="pit-card-elevated flex items-center justify-between gap-3 p-3.5 lg:col-span-3">
            <div className="flex items-center gap-2.5">
              <CloudRain
                className="h-5 w-5"
                style={{
                  color: wetRace ? 'var(--status-info)' : 'var(--text-muted)',
                }}
              />
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Wet Race Conditions
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {wetRace ? 'Higher variance & rain skill boost' : 'Standard dry forecast'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={wetRace}
              aria-label="Toggle Wet Race"
              onClick={() => setWetRace((v) => !v)}
              className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors"
              style={{
                backgroundColor: wetRace ? 'var(--status-info)' : '#334155',
              }}
            >
              <span
                className="inline-block h-4 w-4 transform rounded-full bg-white transition-transform"
                style={{
                  transform: wetRace ? 'translateX(22px)' : 'translateX(4px)',
                }}
              />
            </button>
          </div>

          {/* DNF Risk Multiplier Slider */}
          <div className="pit-card-elevated flex flex-col justify-center gap-2 p-3.5 lg:col-span-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame
                  className="h-4 w-4"
                  style={{
                    color:
                      dnfMultiplier > 1.2
                        ? 'var(--status-warning)'
                        : 'var(--text-muted)',
                  }}
                />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  DNF / Chaos Risk Multiplier
                </span>
              </div>
              <span
                className="mono-num rounded px-2 py-0.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  color:
                    Math.abs(dnfMultiplier - 1.0) > 0.001
                      ? 'var(--status-warning)'
                      : 'var(--text-primary)',
                }}
              >
                {dnfMultiplier.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              aria-label="DNF Risk Multiplier"
              min={0.5}
              max={2.5}
              step={0.1}
              value={dnfMultiplier}
              onChange={(e) => setDnfMultiplier(Number(e.target.value))}
              className="pit-slider w-full"
            />
            <div className="mono-num flex justify-between text-[10px] text-[var(--text-muted)]">
              <span>0.5x Clean</span>
              <span>1.0x Normal</span>
              <span>2.5x Chaos</span>
            </div>
          </div>

          {/* Grid Penalty Override Builder */}
          <div className="pit-card-elevated flex flex-col justify-center gap-2.5 p-3.5 lg:col-span-5">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Grid Penalty / Starting Position Override
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Override Driver"
                value={overrideDriver}
                onChange={(e) => setOverrideDriver(e.target.value)}
                className="pit-input min-w-[140px] flex-1 px-2.5 py-1.5 text-xs font-medium"
              >
                {predictions.map((p) => (
                  <option
                    key={p.driver_code}
                    value={p.driver_code}
                    className="bg-[#0e131c] text-white"
                  >
                    {p.driver_code} — {p.driver_name} (P{p.grid ?? '?'})
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>to P</span>
                <input
                  type="number"
                  aria-label="Target Grid Position"
                  min={1}
                  max={22}
                  value={overrideGridPos}
                  onChange={(e) => setOverrideGridPos(Number(e.target.value))}
                  className="pit-input mono-num w-14 px-2 py-1.5 text-center text-xs font-bold"
                />
              </label>

              <button
                type="button"
                onClick={handleAddOverride}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <Plus className="h-3.5 w-3.5" />
                Apply
              </button>
            </div>

            {Object.keys(gridOverrides).length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {Object.entries(gridOverrides).map(([code, pos]) => (
                  <span
                    key={code}
                    className="mono-num inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: 'var(--accent-primary-soft)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--accent-primary-border)',
                    }}
                  >
                    {code} → P{pos}
                    <button
                      type="button"
                      onClick={() => handleRemoveOverride(code)}
                      className="ml-0.5 cursor-pointer rounded-full p-0.5 hover:bg-white/10"
                      aria-label={`Remove override for ${code}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Full Grid Prediction Table */}
      <section className="pit-card overflow-hidden" aria-label="Full Grid Predictions">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Full Grid Probability Matrix ({predictions.length} Drivers)
            </h3>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            Click any row to inspect full model explainability factors
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr
                className="border-b text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                style={{ backgroundColor: 'var(--bg-surface)' }}
              >
                <th className="px-4 py-3">Pred</th>
                <th className="px-4 py-3">Driver</th>
                <th className="px-3 py-3 text-center">Grid</th>
                <th className="min-w-[130px] px-3 py-3">Win %</th>
                <th className="min-w-[130px] px-3 py-3">Podium %</th>
                <th className="min-w-[130px] px-3 py-3">Points %</th>
                <th className="px-3 py-3 text-right">Exp. Pos</th>
                {hasActualResults && (
                  <th className="px-3 py-3 text-center">Actual</th>
                )}
                <th className="min-w-[210px] px-4 py-3">Key Factors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {predictions.map((row: DriverPrediction) => {
                const teamColor = getTeamColor(row.constructor_id, row.constructor_name);
                const isExpanded = expandedDriverId === row.driver_id;
                const overriddenGrid = gridOverrides[row.driver_code];

                return (
                  <PredictionTableRow
                    key={row.driver_id}
                    row={row}
                    teamColor={teamColor}
                    isExpanded={isExpanded}
                    overriddenGrid={overriddenGrid}
                    hasActualResults={hasActualResults}
                    onToggle={() =>
                      setExpandedDriverId((prev) =>
                        prev === row.driver_id ? null : row.driver_id
                      )
                    }
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

interface PredictionTableRowProps {
  row: DriverPrediction;
  teamColor: string;
  isExpanded: boolean;
  overriddenGrid?: number;
  hasActualResults: boolean;
  onToggle: () => void;
}

function PredictionTableRow({
  row,
  teamColor,
  isExpanded,
  overriddenGrid,
  hasActualResults,
  onToggle,
}: PredictionTableRowProps) {
  const actualHit =
    row.actual_position !== null &&
    Math.abs(row.actual_position - row.predicted_rank) <= 1;

  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer transition-colors hover:bg-[var(--bg-card-hover)]"
      >
        {/* Predicted Rank */}
        <td className="mono-num px-4 py-3 font-bold text-[var(--text-primary)]">
          <div className="flex items-center gap-1.5">
            <span>P{row.predicted_rank}</span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
          </div>
        </td>

        {/* Driver & Constructor */}
        <td className="px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span
              className="h-7 w-1 shrink-0 rounded-full"
              style={{ backgroundColor: teamColor }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="mono-num font-bold text-[var(--text-primary)]">
                  {row.driver_code}
                </span>
                <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
                  {row.driver_name}
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {row.constructor_name}
              </div>
            </div>
          </div>
        </td>

        {/* Grid Position */}
        <td className="mono-num px-3 py-3 text-center">
          <span
            className="inline-block rounded px-2 py-0.5 text-xs font-semibold"
            style={{
              backgroundColor:
                overriddenGrid !== undefined
                  ? 'var(--status-warning-soft)'
                  : 'var(--bg-elevated)',
              color:
                overriddenGrid !== undefined
                  ? 'var(--status-warning)'
                  : 'var(--text-secondary)',
            }}
          >
            P{row.grid ?? '—'}
          </span>
        </td>

        {/* Win % */}
        <td className="px-3 py-3">
          <ProbabilityBar value={row.win_prob} color="var(--accent-primary)" />
        </td>

        {/* Podium % */}
        <td className="px-3 py-3">
          <ProbabilityBar value={row.podium_prob} color={teamColor} />
        </td>

        {/* Points % */}
        <td className="px-3 py-3">
          <ProbabilityBar value={row.points_prob} color="#38BDF8" />
        </td>

        {/* Expected Position */}
        <td className="mono-num px-3 py-3 text-right font-semibold text-[var(--text-primary)]">
          {row.expected_position.toFixed(2)}
        </td>

        {/* Actual Position */}
        {hasActualResults && (
          <td className="mono-num px-3 py-3 text-center">
            {row.actual_position !== null ? (
              <span
                className="inline-flex items-center justify-center rounded px-2 py-0.5 text-xs font-bold"
                style={{
                  backgroundColor: actualHit
                    ? 'var(--status-positive-soft)'
                    : 'var(--bg-elevated)',
                  color: actualHit
                    ? 'var(--status-positive)'
                    : 'var(--text-primary)',
                }}
              >
                P{row.actual_position}
              </span>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">
                <Minus className="mx-auto h-3.5 w-3.5" />
              </span>
            )}
          </td>
        )}

        {/* Inline Explainability Factors (top 2) */}
        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {row.factors.slice(0, 2).map((f) => (
              <FactorBadge key={f.feature} factor={f} />
            ))}
          </div>
        </td>
      </tr>

      {/* Expanded Factor Detail Row */}
      {isExpanded && (
        <tr style={{ backgroundColor: 'rgba(15, 20, 30, 0.7)' }}>
          <td colSpan={hasActualResults ? 9 : 8} className="px-6 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Model Explainability Breakdown — {row.driver_name} ({row.driver_code})
              </p>
              <span className="text-[11px] text-[var(--text-muted)]">
                Positive (+) boosts predicted finish • Negative (-) penalizes finish
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {row.factors.length > 0 ? (
                row.factors.map((f) => <FactorBadge key={f.feature} factor={f} />)
              ) : (
                <span className="text-xs text-[var(--text-muted)]">
                  No factor attribution available for this entry.
                </span>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
