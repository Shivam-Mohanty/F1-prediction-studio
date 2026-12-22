import { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { f1Api } from '../api/client';
import { ErrorBanner, LoadingState } from '../components/StatusViews';
import type { BacktestResponse } from '../types/f1';

interface BacktestPageProps {
  seasons: number[];
  selectedSeason: number;
  onSeasonChange: (season: number) => void;
}

interface KpiItem {
  label: string;
  modelValue: string;
  baselineValue: string;
  deltaText: string;
  modelBetter: boolean;
  subtitle: string;
}

export function BacktestPage({
  seasons,
  selectedSeason,
  onSeasonChange,
}: BacktestPageProps) {
  const [data, setData] = useState<BacktestResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBacktest = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await f1Api.getBacktest(selectedSeason, signal);
      setData(res);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError((err as Error).message || `Backtest data unavailable for ${selectedSeason}.`);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadBacktest(controller.signal);
    return () => controller.abort();
  }, [selectedSeason]);

  const kpis: KpiItem[] = data
    ? [
        {
          label: 'Winner Accuracy',
          modelValue: `${(data.model.winner_accuracy * 100).toFixed(1)}%`,
          baselineValue: `${(data.baseline.winner_accuracy * 100).toFixed(1)}%`,
          deltaText: `${
            data.model.winner_accuracy >= data.baseline.winner_accuracy ? '+' : ''
          }${((data.model.winner_accuracy - data.baseline.winner_accuracy) * 100).toFixed(1)} pp`,
          modelBetter: data.model.winner_accuracy >= data.baseline.winner_accuracy,
          subtitle: 'Exact P1 winner hit rate',
        },
        {
          label: 'Podium Overlap',
          modelValue: `${data.model.podium_overlap_avg.toFixed(2)} / 3`,
          baselineValue: `${data.baseline.podium_overlap_avg.toFixed(2)} / 3`,
          deltaText: `${
            data.model.podium_overlap_avg >= data.baseline.podium_overlap_avg ? '+' : ''
          }${(data.model.podium_overlap_avg - data.baseline.podium_overlap_avg).toFixed(2)}`,
          modelBetter: data.model.podium_overlap_avg >= data.baseline.podium_overlap_avg,
          subtitle: 'Avg top-3 drivers matched',
        },
        {
          label: 'Position MAE',
          modelValue: data.model.mae_position.toFixed(2),
          baselineValue: data.baseline.mae_position.toFixed(2),
          deltaText: `${
            data.model.mae_position <= data.baseline.mae_position ? '' : '+'
          }${(data.model.mae_position - data.baseline.mae_position).toFixed(2)}`,
          modelBetter: data.model.mae_position <= data.baseline.mae_position,
          subtitle: 'Lower is better (positions)',
        },
        {
          label: 'Win Brier Score',
          modelValue: data.model.brier_score_win.toFixed(4),
          baselineValue: data.baseline.brier_score_win.toFixed(4),
          deltaText: `${
            data.model.brier_score_win <= data.baseline.brier_score_win ? '' : '+'
          }${(data.model.brier_score_win - data.baseline.brier_score_win).toFixed(4)}`,
          modelBetter: data.model.brier_score_win <= data.baseline.brier_score_win,
          subtitle: 'Lower is better (calibration)',
        },
        {
          label: 'Spearman Rank ρ',
          modelValue: data.model.spearman_corr_avg.toFixed(3),
          baselineValue: data.baseline.spearman_corr_avg.toFixed(3),
          deltaText: `${
            data.model.spearman_corr_avg >= data.baseline.spearman_corr_avg ? '+' : ''
          }${(data.model.spearman_corr_avg - data.baseline.spearman_corr_avg).toFixed(3)}`,
          modelBetter: data.model.spearman_corr_avg >= data.baseline.spearman_corr_avg,
          subtitle: 'Full-grid rank correlation',
        },
      ]
    : [];

  const chartData =
    data?.races.map((r) => ({
      round: `R${r.round}`,
      race_name: r.race_name,
      mae: Number(r.mae.toFixed(2)),
      podium_overlap: r.podium_overlap,
    })) ?? [];

  return (
    <div className="space-y-6">
      {/* Header & Season Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span
            className="mono-num rounded px-2 py-0.5 text-xs font-bold uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--accent-primary-soft)',
              color: 'var(--accent-primary)',
              border: '1px solid var(--accent-primary-border)',
            }}
          >
            Out-of-Sample Evaluation
          </span>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            {selectedSeason} Model Backtest Tracker
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Comparing LightGBM + Monte Carlo race predictions against the Qualifying / Grid baseline.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Backtest Season:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {seasons.slice(0, 6).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => onSeasonChange(yr)}
                className="mono-num cursor-pointer rounded-md px-3 py-1.5 text-xs font-bold transition-colors"
                style={{
                  backgroundColor:
                    yr === selectedSeason
                      ? 'var(--accent-primary)'
                      : 'var(--bg-card)',
                  color: yr === selectedSeason ? '#FFFFFF' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {yr}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && !data && (
        <LoadingState
          title={`Running ${selectedSeason} season backtest...`}
          subtitle="Evaluating winner accuracy, podium overlap, MAE, Brier score, and Spearman correlation."
        />
      )}

      {error && (
        <ErrorBanner
          title={`Backtest Unavailable for ${selectedSeason}`}
          message={error}
          onRetry={() => loadBacktest()}
        />
      )}

      {data && (
        <>
          {/* KPI Comparison Cards */}
          <section
            aria-label="Backtest Metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            {kpis.map((kpi) => (
              <div key={kpi.label} className="pit-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    {kpi.label}
                  </span>
                  <span
                    className="mono-num rounded px-1.5 py-0.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: kpi.modelBetter
                        ? 'var(--status-positive-soft)'
                        : 'var(--status-negative-soft)',
                      color: kpi.modelBetter
                        ? 'var(--status-positive)'
                        : 'var(--status-negative)',
                    }}
                  >
                    {kpi.deltaText}
                  </span>
                </div>

                <p className="mono-num mt-2 text-2xl font-extrabold text-[var(--text-primary)]">
                  {kpi.modelValue}
                </p>

                <div className="mt-2 flex items-center justify-between border-t pt-2 text-[11px]">
                  <span className="text-[var(--text-muted)]">Grid Baseline</span>
                  <span className="mono-num font-semibold text-[var(--text-secondary)]">
                    {kpi.baselineValue}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                  {kpi.subtitle}
                </p>
              </div>
            ))}
          </section>

          {/* Per-Race MAE & Podium Hits Chart */}
          <section className="pit-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3
                  className="h-4 w-4"
                  style={{ color: 'var(--accent-primary)' }}
                />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Round-by-Round Position MAE &amp; Podium Overlap ({data.rounds_evaluated} Rounds)
                </h3>
              </div>
              <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <Target className="h-3.5 w-3.5 text-[#38BDF8]" /> Bars: Position MAE
                </span>
                <span className="inline-flex items-center gap-1">
                  <TrendingUp className="h-3.5 w-3.5 text-[#22C55E]" /> Line: Podium Hits (0–3)
                </span>
              </div>
            </div>

            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={chartData}
                  margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="round"
                    stroke="var(--chart-axis)"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                  />
                  <YAxis
                    yAxisId="left"
                    stroke="var(--chart-axis)"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    label={{
                      value: 'MAE',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#64748b',
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 3]}
                    ticks={[0, 1, 2, 3]}
                    stroke="var(--chart-axis)"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    label={{
                      value: 'Podium Hits',
                      angle: 90,
                      position: 'insideRight',
                      fill: '#64748b',
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--chart-tooltip-bg)',
                      borderColor: 'var(--border-default)',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.race_name ?? ''
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    yAxisId="left"
                    dataKey="mae"
                    name="Position MAE"
                    fill="#38BDF8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="podium_overlap"
                    name="Podium Hits (0–3)"
                    stroke="#22C55E"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#22C55E' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Race-by-Race Results Table */}
          <section className="pit-card overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Award
                  className="h-4 w-4"
                  style={{ color: 'var(--accent-primary)' }}
                />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Race-by-Race Backtest Audit
                </h3>
              </div>
              <span className="mono-num text-xs text-[var(--text-muted)]">
                {data.races.filter((r) => r.winner_correct).length} / {data.rounds_evaluated} Winners Correct
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr
                    className="border-b text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                    style={{ backgroundColor: 'var(--bg-surface)' }}
                  >
                    <th className="px-4 py-3">Rd</th>
                    <th className="px-4 py-3">Grand Prix</th>
                    <th className="px-4 py-3">Predicted Winner</th>
                    <th className="px-4 py-3">Actual Winner</th>
                    <th className="px-3 py-3 text-center">Winner</th>
                    <th className="px-4 py-3">Predicted Podium</th>
                    <th className="px-4 py-3">Actual Podium</th>
                    <th className="px-3 py-3 text-center">Overlap</th>
                    <th className="px-4 py-3 text-right">MAE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.races.map((race) => (
                    <tr
                      key={race.round}
                      className="transition-colors hover:bg-[var(--bg-card-hover)]"
                    >
                      <td className="mono-num px-4 py-3 font-bold text-[var(--text-muted)]">
                        R{String(race.round).padStart(2, '0')}
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                        {race.race_name}
                      </td>
                      <td className="mono-num px-4 py-3 font-bold text-[var(--text-primary)]">
                        {race.predicted_winner}
                      </td>
                      <td className="mono-num px-4 py-3 font-bold text-[var(--text-secondary)]">
                        {race.actual_winner}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {race.winner_correct ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                            style={{
                              backgroundColor: 'var(--status-positive-soft)',
                              color: 'var(--status-positive)',
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            HIT
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                            style={{
                              backgroundColor: 'var(--status-negative-soft)',
                              color: 'var(--status-negative)',
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            MISS
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {race.predicted_podium.map((code) => {
                            const hit = race.actual_podium.includes(code);
                            return (
                              <span
                                key={`pred-${race.round}-${code}`}
                                className="mono-num rounded px-1.5 py-0.5 text-[11px] font-semibold"
                                style={{
                                  backgroundColor: hit
                                    ? 'var(--status-positive-soft)'
                                    : 'var(--bg-elevated)',
                                  color: hit
                                    ? 'var(--status-positive)'
                                    : 'var(--text-secondary)',
                                }}
                              >
                                {code}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {race.actual_podium.map((code) => (
                            <span
                              key={`act-${race.round}-${code}`}
                              className="mono-num rounded px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                              style={{ backgroundColor: 'var(--bg-elevated)' }}
                            >
                              {code}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="mono-num px-3 py-3 text-center font-bold text-[var(--text-primary)]">
                        {race.podium_overlap}/3
                      </td>
                      <td className="mono-num px-4 py-3 text-right font-semibold text-[var(--text-primary)]">
                        {race.mae.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
