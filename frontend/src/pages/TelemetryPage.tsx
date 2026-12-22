import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Gauge,
  Layers,
  Timer,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { f1Api } from '../api/client';
import { ErrorBanner, LoadingState } from '../components/StatusViews';
import type {
  RaceSummary,
  TelemetryCompareResponse,
  TelemetryDriver,
  TelemetryPaceResponse,
  TireStint,
} from '../types/f1';
import {
  COMPOUND_STYLES,
  formatLapTime,
  getCompoundStyle,
  getTeamColor,
} from '../utils/teamColors';

interface TelemetryPageProps {
  season: number;
  round: number | null;
  raceSummary?: RaceSummary;
}

type TelemetrySubView = 'compare' | 'pace';
type PaceSession = 'R' | 'FP2';

const FASTF1_LOADING_SUBTITLE =
  'Fetching FastF1 session telemetry... first load takes ~15s and is cached locally.';

export function TelemetryPage({ season, round, raceSummary }: TelemetryPageProps) {
  const [subView, setSubView] = useState<TelemetrySubView>('compare');

  // Qualifying Compare State
  const [drivers, setDrivers] = useState<TelemetryDriver[]>([]);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [driversError, setDriversError] = useState<string | null>(null);
  const [driver1, setDriver1] = useState<string>('');
  const [driver2, setDriver2] = useState<string>('');
  const [compareData, setCompareData] = useState<TelemetryCompareResponse | null>(null);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  // Race Pace & Stints State
  const [paceSession, setPaceSession] = useState<PaceSession>('R');
  const [paceData, setPaceData] = useState<TelemetryPaceResponse | null>(null);
  const [loadingPace, setLoadingPace] = useState(false);
  const [paceError, setPaceError] = useState<string | null>(null);
  const [selectedPaceDrivers, setSelectedPaceDrivers] = useState<string[]>([]);

  // Reset when season/round changes
  useEffect(() => {
    setDrivers([]);
    setDriver1('');
    setDriver2('');
    setCompareData(null);
    setDriversError(null);
    setCompareError(null);
    setPaceData(null);
    setPaceError(null);
    setSelectedPaceDrivers([]);
  }, [season, round]);

  // Fetch Qualifying drivers list when in compare mode
  const loadDrivers = async (signal?: AbortSignal) => {
    if (!round) return;
    setLoadingDrivers(true);
    setDriversError(null);
    try {
      const res = await f1Api.getTelemetryDrivers(season, round, 'Q', signal);
      setDrivers(res.drivers);
      if (res.drivers.length >= 2) {
        setDriver1(res.drivers[0].driver_code);
        setDriver2(res.drivers[1].driver_code);
      } else if (res.drivers.length === 1) {
        setDriver1(res.drivers[0].driver_code);
        setDriver2(res.drivers[0].driver_code);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setDriversError(
        (err as Error).message || 'Unable to load FastF1 Qualifying drivers.'
      );
    } finally {
      setLoadingDrivers(false);
    }
  };

  useEffect(() => {
    if (!round || subView !== 'compare') return;
    const controller = new AbortController();
    loadDrivers(controller.signal);
    return () => controller.abort();
  }, [season, round, subView]);

  // Fetch lap comparison whenever driver1 / driver2 change
  const loadCompare = async (signal?: AbortSignal) => {
    if (!round || !driver1 || !driver2) return;
    setLoadingCompare(true);
    setCompareError(null);
    try {
      const res = await f1Api.getTelemetryCompare(
        season,
        round,
        driver1,
        driver2,
        'Q',
        signal
      );
      setCompareData(res);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setCompareError(
        (err as Error).message || 'Unable to compare driver telemetry laps.'
      );
    } finally {
      setLoadingCompare(false);
    }
  };

  useEffect(() => {
    if (!round || subView !== 'compare' || !driver1 || !driver2) return;
    const controller = new AbortController();
    loadCompare(controller.signal);
    return () => controller.abort();
  }, [season, round, subView, driver1, driver2]);

  // Fetch Race/FP2 pace & tire stints when in pace mode
  const loadPace = async (signal?: AbortSignal) => {
    if (!round) return;
    setLoadingPace(true);
    setPaceError(null);
    try {
      const res = await f1Api.getTelemetryPace(season, round, paceSession, signal);
      setPaceData(res);

      // Default select top 5 drivers by lap count / fastest median pace
      const byDriver = new Map<string, number[]>();
      for (const lap of res.laps) {
        const arr = byDriver.get(lap.driver_code) ?? [];
        arr.push(lap.lap_time_s);
        byDriver.set(lap.driver_code, arr);
      }
      const rankedDrivers = Array.from(byDriver.entries())
        .map(([code, times]) => {
          const sorted = [...times].sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)] ?? 999;
          return { code, count: times.length, median };
        })
        .sort((a, b) => a.median - b.median)
        .slice(0, 5)
        .map((d) => d.code);

      setSelectedPaceDrivers(rankedDrivers);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setPaceError(
        (err as Error).message || `Unable to load ${paceSession} pace & stint data.`
      );
    } finally {
      setLoadingPace(false);
    }
  };

  useEffect(() => {
    if (!round || subView !== 'pace') return;
    const controller = new AbortController();
    loadPace(controller.signal);
    return () => controller.abort();
  }, [season, round, subView, paceSession]);

  // Transform compare arrays into Recharts series
  const compareChartData = useMemo(() => {
    if (!compareData) return [];
    const len = compareData.distance.length;
    const rows = [];
    for (let i = 0; i < len; i++) {
      rows.push({
        distance: Math.round(compareData.distance[i]),
        d1Speed: compareData.d1_speed[i],
        d2Speed: compareData.d2_speed[i],
        delta: Number((compareData.delta_s[i] ?? 0).toFixed(3)),
        d1Throttle: compareData.d1_throttle[i],
        d2Throttle: compareData.d2_throttle[i],
        d1Brake: compareData.d1_brake[i],
        d2Brake: compareData.d2_brake[i],
      });
    }
    return rows;
  }, [compareData]);

  // Determine distinct line colors when comparing teammates
  const d1Color = useMemo(
    () =>
      compareData
        ? getTeamColor(null, compareData.driver1.team, compareData.driver1.color)
        : '#E10600',
    [compareData]
  );
  const d2ColorRaw = useMemo(
    () =>
      compareData
        ? getTeamColor(null, compareData.driver2.team, compareData.driver2.color)
        : '#38BDF8',
    [compareData]
  );
  const sameTeamColors = d1Color.toLowerCase() === d2ColorRaw.toLowerCase();
  const d2Color = sameTeamColors ? '#F8FAFC' : d2ColorRaw;

  // Group tire stints by driver
  const stintsByDriver = useMemo(() => {
    if (!paceData) return { drivers: [] as { code: string; color: string; stints: TireStint[] }[], maxLap: 1 };
    const map = new Map<string, { code: string; color: string; stints: TireStint[] }>();
    let maxLap = 1;
    for (const s of paceData.stints) {
      if (s.lap_end > maxLap) maxLap = s.lap_end;
      const existing = map.get(s.driver_code);
      if (existing) {
        existing.stints.push(s);
      } else {
        map.set(s.driver_code, {
          code: s.driver_code,
          color: getTeamColor(null, null, s.team_color),
          stints: [s],
        });
      }
    }
    const list = Array.from(map.values()).map((d) => ({
      ...d,
      stints: d.stints.sort((a, b) => a.stint_number - b.stint_number),
    }));
    return { drivers: list, maxLap };
  }, [paceData]);

  // All available pace drivers & color map
  const paceDriverMeta = useMemo(() => {
    if (!paceData) return [] as { code: string; color: string }[];
    const seen = new Map<string, string>();
    for (const lap of paceData.laps) {
      if (!seen.has(lap.driver_code)) {
        seen.set(lap.driver_code, getTeamColor(null, null, lap.team_color));
      }
    }
    return Array.from(seen.entries()).map(([code, color]) => ({ code, color }));
  }, [paceData]);

  // Build pivoted lap-by-lap pace chart data
  const paceChartData = useMemo(() => {
    if (!paceData || selectedPaceDrivers.length === 0) return [];
    const selectedSet = new Set(selectedPaceDrivers);
    const byLap = new Map<number, Record<string, number>>();

    for (const lap of paceData.laps) {
      if (!selectedSet.has(lap.driver_code)) continue;
      const row = byLap.get(lap.lap_number) ?? { lap_number: lap.lap_number };
      row[lap.driver_code] = Number(lap.lap_time_s.toFixed(3));
      byLap.set(lap.lap_number, row);
    }

    return Array.from(byLap.values()).sort((a, b) => a.lap_number - b.lap_number);
  }, [paceData, selectedPaceDrivers]);

  const togglePaceDriver = (code: string) => {
    setSelectedPaceDrivers((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  if (!round) {
    return (
      <LoadingState
        title="Select a Grand Prix"
        subtitle="Waiting for season calendar to load..."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Sub-View Switcher */}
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
            FastF1 Telemetry • {season} R{round}
          </span>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            {raceSummary?.race_name ?? `Round ${round}`} — Telemetry &amp; Pace Explorer
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            High-resolution speed traces, lap delta analysis, tire strategies, and clean race pace.
          </p>
        </div>

        {/* Sub-view Toggle */}
        <div
          className="flex items-center gap-1 rounded-lg p-1"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => setSubView('compare')}
            className="flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all sm:text-sm"
            style={{
              backgroundColor:
                subView === 'compare' ? 'var(--bg-elevated)' : 'transparent',
              color:
                subView === 'compare'
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
            }}
          >
            <Gauge className="h-4 w-4" />
            Qualifying Lap Comparison
          </button>
          <button
            type="button"
            onClick={() => setSubView('pace')}
            className="flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all sm:text-sm"
            style={{
              backgroundColor:
                subView === 'pace' ? 'var(--bg-elevated)' : 'transparent',
              color:
                subView === 'pace'
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
            }}
          >
            <Layers className="h-4 w-4" />
            Race Pace &amp; Tire Stints
          </button>
        </div>
      </div>

      {/* ====================================================================
          SUB-VIEW 1: QUALIFYING LAP COMPARISON
          ==================================================================== */}
      {subView === 'compare' && (
        <div className="space-y-5">
          {/* Driver Selector Bar */}
          <div className="pit-card flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: d1Color }}
                />
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Driver 1
                </label>
                <select
                  aria-label="Driver 1"
                  value={driver1}
                  disabled={loadingDrivers || drivers.length === 0}
                  onChange={(e) => setDriver1(e.target.value)}
                  className="pit-input mono-num px-2.5 py-1.5 text-xs font-semibold sm:text-sm"
                >
                  {drivers.map((d) => (
                    <option
                      key={d.driver_code}
                      value={d.driver_code}
                      className="bg-[#0e131c] text-white"
                    >
                      {d.driver_code} — {d.driver_name}{' '}
                      {d.fastest_lap_str ? `(${d.fastest_lap_str})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-xs font-bold text-[var(--text-muted)]">VS</span>

              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: d2Color }}
                />
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Driver 2
                </label>
                <select
                  aria-label="Driver 2"
                  value={driver2}
                  disabled={loadingDrivers || drivers.length === 0}
                  onChange={(e) => setDriver2(e.target.value)}
                  className="pit-input mono-num px-2.5 py-1.5 text-xs font-semibold sm:text-sm"
                >
                  {drivers.map((d) => (
                    <option
                      key={d.driver_code}
                      value={d.driver_code}
                      className="bg-[#0e131c] text-white"
                    >
                      {d.driver_code} — {d.driver_name}{' '}
                      {d.fastest_lap_str ? `(${d.fastest_lap_str})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {compareData && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="pit-card-elevated px-3 py-1.5 text-xs">
                  <span className="font-bold" style={{ color: d1Color }}>
                    {compareData.driver1.code}
                  </span>{' '}
                  <span className="mono-num text-[var(--text-primary)]">
                    {compareData.driver1.lap_time_str}
                  </span>
                </div>
                <div className="pit-card-elevated px-3 py-1.5 text-xs">
                  <span className="font-bold" style={{ color: d2Color }}>
                    {compareData.driver2.code}
                  </span>{' '}
                  <span className="mono-num text-[var(--text-primary)]">
                    {compareData.driver2.lap_time_str}
                  </span>
                </div>
                <div
                  className="mono-num rounded-md px-3 py-1.5 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--accent-primary-soft)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--accent-primary-border)',
                  }}
                >
                  Δ {(compareData.lap_delta_ms / 1000 >= 0 ? '+' : '')}
                  {(compareData.lap_delta_ms / 1000).toFixed(3)}s
                </div>
              </div>
            )}
          </div>

          {driversError && (
            <ErrorBanner
              title="Qualifying Telemetry Unavailable"
              message={driversError}
              onRetry={() => loadDrivers()}
            />
          )}

          {compareError && (
            <ErrorBanner
              title="Lap Comparison Unavailable"
              message={compareError}
              onRetry={() => loadCompare()}
            />
          )}

          {(loadingDrivers || loadingCompare) && !compareData && !driversError && !compareError && (
            <LoadingState
              title="Loading Qualifying Telemetry..."
              subtitle={FASTF1_LOADING_SUBTITLE}
            />
          )}

          {compareData && compareChartData.length > 0 && (
            <div className="space-y-5">
              {/* 1. Speed Trace */}
              <div className="pit-card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity
                      className="h-4 w-4"
                      style={{ color: 'var(--accent-primary)' }}
                    />
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Speed Trace (km/h vs Distance)
                    </h3>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    {compareData.driver1.code} vs {compareData.driver2.code} • Qualifying Fastest Lap
                  </span>
                </div>
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={compareChartData}
                      syncId="f1-telemetry"
                      margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="distance"
                        stroke="var(--chart-axis)"
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        tickFormatter={(v) => `${v}m`}
                      />
                      <YAxis
                        stroke="var(--chart-axis)"
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        domain={['auto', 'auto']}
                        unit=" km/h"
                        width={68}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          borderColor: 'var(--border-default)',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(v) => `Distance: ${v} m`}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="d1Speed"
                        name={`${compareData.driver1.code} Speed`}
                        stroke={d1Color}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="d2Speed"
                        name={`${compareData.driver2.code} Speed`}
                        stroke={d2Color}
                        strokeWidth={2}
                        strokeDasharray={sameTeamColors ? '5 3' : undefined}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 2. Delta Time Chart */}
              <div className="pit-card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Timer
                      className="h-4 w-4"
                      style={{ color: 'var(--status-info)' }}
                    />
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Cumulative Time Delta (s vs Distance)
                    </h3>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    Delta ({compareData.driver2.code} − {compareData.driver1.code}) • Above 0 = {compareData.driver1.code} ahead
                  </span>
                </div>
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={compareChartData}
                      syncId="f1-telemetry"
                      margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="distance"
                        stroke="var(--chart-axis)"
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        tickFormatter={(v) => `${v}m`}
                      />
                      <YAxis
                        stroke="var(--chart-axis)"
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        tickFormatter={(v) => `${v >= 0 ? '+' : ''}${Number(v).toFixed(2)}s`}
                        width={68}
                      />
                      <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          borderColor: 'var(--border-default)',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(v) => `Distance: ${v} m`}
                        formatter={(val) => {
                          const num = Number(val);
                          return [
                            `${num >= 0 ? '+' : ''}${num.toFixed(3)}s`,
                            'Delta',
                          ];
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="delta"
                        name="Time Delta (s)"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 3. Throttle & Brake Traces */}
              <div className="pit-card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Throttle &amp; Brake Application (% vs Distance)
                  </h3>
                  <span className="text-xs text-[var(--text-muted)]">
                    Solid = Throttle % • Dashed = Brake %
                  </span>
                </div>
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={compareChartData}
                      syncId="f1-telemetry"
                      margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="distance"
                        stroke="var(--chart-axis)"
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        tickFormatter={(v) => `${v}m`}
                      />
                      <YAxis
                        stroke="var(--chart-axis)"
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        domain={[0, 105]}
                        unit="%"
                        width={54}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          borderColor: 'var(--border-default)',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(v) => `Distance: ${v} m`}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="d1Throttle"
                        name={`${compareData.driver1.code} Throttle`}
                        stroke={d1Color}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="d2Throttle"
                        name={`${compareData.driver2.code} Throttle`}
                        stroke={d2Color}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="stepAfter"
                        dataKey="d1Brake"
                        name={`${compareData.driver1.code} Brake`}
                        stroke={d1Color}
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="stepAfter"
                        dataKey="d2Brake"
                        name={`${compareData.driver2.code} Brake`}
                        stroke={d2Color}
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          SUB-VIEW 2: RACE PACE & TIRE STINTS
          ==================================================================== */}
      {subView === 'pace' && (
        <div className="space-y-5">
          {/* Session Switcher */}
          <div className="pit-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Session:
              </span>
              {(['R', 'FP2'] as PaceSession[]).map((sess) => (
                <button
                  key={sess}
                  type="button"
                  onClick={() => setPaceSession(sess)}
                  className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor:
                      paceSession === sess
                        ? 'var(--accent-primary)'
                        : 'var(--bg-elevated)',
                    color:
                      paceSession === sess ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                >
                  {sess === 'R' ? 'Race (R)' : 'Practice 2 (FP2)'}
                </button>
              ))}
            </div>

            {/* Tire Compound Legend */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {(['SOFT', 'MEDIUM', 'HARD', 'INTERMEDIATE', 'WET'] as const).map(
                (key) => {
                  const style = COMPOUND_STYLES[key];
                  return (
                    <span
                      key={key}
                      className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]"
                    >
                      <span
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-extrabold"
                        style={{
                          backgroundColor: style.color,
                          color: style.textColor,
                        }}
                      >
                        {style.short}
                      </span>
                      {style.label}
                    </span>
                  );
                }
              )}
            </div>
          </div>

          {paceError && (
            <ErrorBanner
              title="Pace & Stint Data Unavailable"
              message={paceError}
              onRetry={() => loadPace()}
            />
          )}

          {loadingPace && !paceData && !paceError && (
            <LoadingState
              title={`Loading ${paceSession === 'R' ? 'Race' : 'FP2'} Pace & Tire Stints...`}
              subtitle={FASTF1_LOADING_SUBTITLE}
            />
          )}

          {paceData && (
            <>
              {/* Tire Stint Timeline */}
              <div className="pit-card p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Tire Stint Timeline ({paceData.session})
                  </h3>
                  <span className="mono-num text-xs text-[var(--text-muted)]">
                    Total Laps: {stintsByDriver.maxLap}
                  </span>
                </div>

                {stintsByDriver.drivers.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No tire stint data available for this session.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {stintsByDriver.drivers.map((entry) => (
                      <div
                        key={entry.code}
                        className="flex items-center gap-3"
                      >
                        <div className="flex w-16 shrink-0 items-center gap-1.5">
                          <span
                            className="h-4 w-1 rounded-full"
                            style={{ backgroundColor: entry.color }}
                          />
                          <span className="mono-num text-xs font-bold text-[var(--text-primary)]">
                            {entry.code}
                          </span>
                        </div>
                        <div
                          className="relative flex h-6 flex-1 overflow-hidden rounded"
                          style={{ backgroundColor: 'var(--bg-surface)' }}
                        >
                          {entry.stints.map((stint) => {
                            const style = getCompoundStyle(stint.compound);
                            const leftPct =
                              ((stint.lap_start - 1) / stintsByDriver.maxLap) * 100;
                            const widthPct =
                              (stint.lap_count / stintsByDriver.maxLap) * 100;

                            return (
                              <div
                                key={`${entry.code}-${stint.stint_number}`}
                                className="mono-num absolute top-0.5 bottom-0.5 flex items-center justify-center overflow-hidden rounded-sm text-[10px] font-bold"
                                style={{
                                  left: `${leftPct}%`,
                                  width: `calc(${Math.max(widthPct, 2)}% - 2px)`,
                                  backgroundColor: style.color,
                                  color: style.textColor,
                                }}
                                title={`${entry.code} Stint ${stint.stint_number}: ${style.label} (Laps ${stint.lap_start}–${stint.lap_end}, ${stint.lap_count} laps)`}
                              >
                                {widthPct > 7 ? `${style.short} (${stint.lap_count})` : style.short}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Clean Lap Time Pace Chart */}
              <div className="pit-card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Clean Lap Time Pace Chart
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Click driver pills below to toggle lap-by-lap pace traces (defaults to top 5).
                    </p>
                  </div>
                  <span className="mono-num text-xs text-[var(--text-muted)]">
                    {selectedPaceDrivers.length} selected
                  </span>
                </div>

                {/* Clickable Driver Filter Pills */}
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {paceDriverMeta.map((d) => {
                    const active = selectedPaceDrivers.includes(d.code);
                    return (
                      <button
                        key={d.code}
                        type="button"
                        onClick={() => togglePaceDriver(d.code)}
                        className="mono-num inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-all"
                        style={{
                          backgroundColor: active
                            ? 'var(--bg-elevated)'
                            : 'var(--bg-surface)',
                          color: active
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)',
                          border: `1px solid ${
                            active ? d.color : 'var(--border-subtle)'
                          }`,
                          opacity: active ? 1 : 0.65,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: d.color }}
                        />
                        {d.code}
                      </button>
                    );
                  })}
                </div>

                {paceChartData.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                    Select at least one driver above to plot lap times.
                  </p>
                ) : (
                  <div className="h-[320px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={paceChartData}
                        margin={{ top: 8, right: 16, left: 6, bottom: 4 }}
                      >
                        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                        <XAxis
                          dataKey="lap_number"
                          stroke="var(--chart-axis)"
                          tick={{ fontSize: 11, fill: '#94a3b8' }}
                          tickFormatter={(v) => `L${v}`}
                        />
                        <YAxis
                          stroke="var(--chart-axis)"
                          tick={{ fontSize: 11, fill: '#94a3b8' }}
                          domain={['auto', 'auto']}
                          tickFormatter={(v) => formatLapTime(Number(v))}
                          width={74}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--chart-tooltip-bg)',
                            borderColor: 'var(--border-default)',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                          labelFormatter={(v) => `Lap ${v}`}
                          formatter={(val, name) => [
                            formatLapTime(Number(val)),
                            String(name),
                          ]}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        {selectedPaceDrivers.map((code) => {
                          const meta = paceDriverMeta.find((m) => m.code === code);
                          return (
                            <Line
                              key={code}
                              type="monotone"
                              dataKey={code}
                              name={code}
                              stroke={meta?.color ?? '#38BDF8'}
                              strokeWidth={2}
                              dot={{ r: 2 }}
                              connectNulls
                              isAnimationActive={false}
                            />
                          );
                        })}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
