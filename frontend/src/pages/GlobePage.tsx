import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Compass,
  Flag,
  Flame,
  Gauge,
  Globe,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import { fetchCircuitDetail, fetchCircuits } from '../api/client';
import { ErrorBanner, LoadingState } from '../components/StatusViews';
import {
  CobeGlobeAnalytics,
  type CircuitGlobeMarker,
} from '../components/ui/cobe-globe-analytics';
import type { CircuitDetailResponse, CircuitSummary } from '../types/f1';
import { getTeamColor } from '../utils/teamColors';

interface GlobePageProps {
  onAnalyzeRace: (season: number, round: number) => void;
}

const ICONIC_CIRCUIT_IDS = ['monaco', 'silverstone', 'monza', 'spa', 'suzuka'];

export function GlobePage({ onAnalyzeRace }: GlobePageProps) {
  const [circuits, setCircuits] = useState<CircuitSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCircuitId, setSelectedCircuitId] = useState<string | null>(null);

  const [detail, setDetail] = useState<CircuitDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Load full circuits list once
  const loadCircuits = async (signal?: AbortSignal) => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetchCircuits(signal);
      setCircuits(res.circuits);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setListError((err as Error).message || 'Failed to load F1 circuits catalog.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadCircuits(controller.signal);
    return () => controller.abort();
  }, []);

  // Load track dossier whenever selectedCircuitId changes
  useEffect(() => {
    if (!selectedCircuitId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    const controller = new AbortController();
    const loadDetail = async () => {
      setLoadingDetail(true);
      setDetailError(null);
      try {
        const res = await fetchCircuitDetail(selectedCircuitId, controller.signal);
        setDetail(res);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setDetailError((err as Error).message || 'Unable to load circuit analysis.');
        setDetail(null);
      } finally {
        setLoadingDetail(false);
      }
    };
    loadDetail();
    return () => controller.abort();
  }, [selectedCircuitId]);

  const filteredCircuits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return circuits;
    return circuits.filter(
      (c) =>
        c.circuit_name.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.locality.toLowerCase().includes(q) ||
        c.circuit_id.toLowerCase().includes(q)
    );
  }, [circuits, searchQuery]);

  const globeMarkers = useMemo<CircuitGlobeMarker[]>(
    () =>
      circuits.map((c) => ({
        id: c.circuit_id,
        label: c.locality || c.country,
        country: c.country,
        location: [c.lat, c.lng],
        winLeaderCode: c.top_winner?.driver_code,
        winLeaderCount: c.top_winner?.wins,
        teamColor: c.top_winner
          ? getTeamColor(c.top_winner.constructor_id, null)
          : undefined,
      })),
    [circuits]
  );

  const selectedSummary = useMemo(
    () => circuits.find((c) => c.circuit_id === selectedCircuitId) ?? null,
    [circuits, selectedCircuitId]
  );

  const totalRacesAnalyzed = useMemo(
    () => circuits.reduce((sum, c) => sum + c.races_count, 0),
    [circuits]
  );

  const iconicCircuits = useMemo(() => {
    const matched = ICONIC_CIRCUIT_IDS.map((id) =>
      circuits.find((c) => c.circuit_id === id)
    ).filter((c): c is CircuitSummary => Boolean(c));
    return matched.length > 0 ? matched : circuits.slice(0, 5);
  }, [circuits]);

  if (loadingList && circuits.length === 0) {
    return (
      <LoadingState
        title="Loading 3D F1 Circuit Globe..."
        subtitle="Mapping 2018–2026 Grand Prix circuits, coordinates, and historical track DNA."
      />
    );
  }

  if (listError && circuits.length === 0) {
    return (
      <ErrorBanner
        title="Circuit Globe Unavailable"
        message={listError}
        onRetry={() => loadCircuits()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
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
            3D Global Circuit Explorer
          </span>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            F1 Circuit Globe &amp; Track DNA Dossier
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Drag to spin the globe or click any Grand Prix pin to fly in and inspect historical winners, qualifying records, and track facts.
          </p>
        </div>

        {selectedCircuitId && (
          <button
            type="button"
            onClick={() => setSelectedCircuitId(null)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-[var(--bg-card-hover)]"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-default)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset View
          </button>
        )}
      </div>

      {/* Main Split Layout: Left = 3D Globe & Selector, Right = Track Analysis Dossier */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: 3D Globe + Search + Clickable Circuit Pills */}
        <div className="space-y-4 lg:col-span-6">
          <div className="pit-card relative overflow-hidden p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Compass className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
                <span>
                  {selectedSummary
                    ? `Focused: ${selectedSummary.circuit_name} (${selectedSummary.country})`
                    : `${circuits.length} F1 Circuits • Drag to rotate, click pin to zoom`}
                </span>
              </div>
              {selectedCircuitId && (
                <button
                  type="button"
                  onClick={() => setSelectedCircuitId(null)}
                  className="mono-num cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold transition-colors"
                  style={{
                    backgroundColor: 'var(--accent-primary-soft)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  Zoom Out
                </button>
              )}
            </div>

            <div className="mx-auto max-w-[520px]">
              <CobeGlobeAnalytics
                markers={globeMarkers}
                selectedCircuitId={selectedCircuitId}
                onSelectCircuit={setSelectedCircuitId}
              />
            </div>
          </div>

          {/* Search & Quick Circuit Pills */}
          <div className="pit-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Jump to Circuit ({filteredCircuits.length})
              </h3>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by track or country..."
                  className="pit-input w-full py-1.5 pr-3 pl-8 text-xs"
                />
              </div>
            </div>

            <div className="flex max-h-[190px] flex-wrap gap-1.5 overflow-y-auto pr-1">
              {filteredCircuits.map((c) => {
                const active = c.circuit_id === selectedCircuitId;
                const leaderColor = c.top_winner
                  ? getTeamColor(c.top_winner.constructor_id, null)
                  : 'var(--accent-primary)';
                return (
                  <button
                    key={c.circuit_id}
                    type="button"
                    onClick={() => setSelectedCircuitId(c.circuit_id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all"
                    style={{
                      backgroundColor: active
                        ? 'var(--accent-primary)'
                        : 'var(--bg-surface)',
                      color: active ? '#FFFFFF' : 'var(--text-secondary)',
                      border: `1px solid ${
                        active ? 'var(--accent-primary)' : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: active ? '#FFFFFF' : leaderColor,
                      }}
                    />
                    <span>{c.locality || c.country}</span>
                    {c.top_winner && (
                      <span
                        className="mono-num text-[10px] font-bold"
                        style={{ opacity: active ? 0.9 : 0.7 }}
                      >
                        {c.top_winner.driver_code}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Track Analysis Dossier */}
        <div className="lg:col-span-6">
          {!selectedCircuitId && (
            <div className="pit-card flex h-full flex-col justify-between p-6">
              <div>
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-lg"
                    style={{ backgroundColor: 'var(--accent-primary-soft)' }}
                  >
                    <Globe
                      className="h-5 w-5"
                      style={{ color: 'var(--accent-primary)' }}
                    />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      Select a Grand Prix Circuit
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Click any marker on the 3D globe or pick an iconic track below.
                    </p>
                  </div>
                </div>

                {/* Global Coverage KPIs */}
                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="pit-card-elevated p-3.5">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      Mapped Circuits
                    </p>
                    <p className="mono-num mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
                      {circuits.length}
                    </p>
                  </div>
                  <div className="pit-card-elevated p-3.5">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      Races Analyzed
                    </p>
                    <p className="mono-num mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
                      {totalRacesAnalyzed}
                    </p>
                  </div>
                  <div className="pit-card-elevated col-span-2 p-3.5 sm:col-span-1">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      Dataset Era
                    </p>
                    <p className="mono-num mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
                      2018–26
                    </p>
                  </div>
                </div>

                {/* Iconic Circuits Quick-Select */}
                <div className="mt-6">
                  <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Iconic Circuits Quick-Select
                  </h4>
                  <div className="space-y-2">
                    {iconicCircuits.map((c) => {
                      const teamColor = c.top_winner
                        ? getTeamColor(c.top_winner.constructor_id, null)
                        : 'var(--accent-primary)';
                      return (
                        <button
                          key={c.circuit_id}
                          type="button"
                          onClick={() => setSelectedCircuitId(c.circuit_id)}
                          className="pit-card-elevated flex w-full cursor-pointer items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-[var(--bg-card-hover)]"
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className="h-8 w-1 rounded-full"
                              style={{ backgroundColor: teamColor }}
                            />
                            <div>
                              <p className="text-sm font-bold text-[var(--text-primary)]">
                                {c.circuit_name}
                              </p>
                              <p className="text-xs text-[var(--text-muted)]">
                                {c.locality}, {c.country} • {c.track_type} •{' '}
                                {c.length_km.toFixed(3)} km
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 text-right">
                            {c.top_winner && (
                              <span className="mono-num rounded bg-[var(--bg-input)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-secondary)]">
                                {c.top_winner.driver_code} ({c.top_winner.wins}W)
                              </span>
                            )}
                            <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {selectedCircuitId && loadingDetail && (
            <LoadingState
              title="Loading Track Analysis Dossier..."
              subtitle="Aggregating wins, fastest qualifying laps, and circuit statistics."
            />
          )}

          {selectedCircuitId && detailError && !loadingDetail && (
            <ErrorBanner
              title="Track Dossier Error"
              message={detailError}
              onRetry={() => setSelectedCircuitId(selectedCircuitId)}
            />
          )}

          {selectedCircuitId && detail && !loadingDetail && (
            <div className="space-y-4">
              {/* 1. Track Header Card */}
              <div className="pit-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor:
                            detail.track_type === 'Street'
                              ? 'var(--status-warning-soft)'
                              : detail.track_type === 'Hybrid'
                                ? 'var(--status-info-soft)'
                                : 'var(--status-positive-soft)',
                          color:
                            detail.track_type === 'Street'
                              ? 'var(--status-warning)'
                              : detail.track_type === 'Hybrid'
                                ? 'var(--status-info)'
                                : 'var(--status-positive)',
                        }}
                      >
                        {detail.track_type} Circuit
                      </span>
                      <span className="mono-num text-xs text-[var(--text-muted)]">
                        First GP: {detail.first_gp}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-extrabold text-[var(--text-primary)] sm:text-xl">
                      {detail.circuit_name}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                      <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      {detail.locality}, {detail.country} ({detail.lat.toFixed(2)}°,{' '}
                      {detail.lng.toFixed(2)}°)
                    </p>
                  </div>

                  {selectedSummary && (
                    <button
                      type="button"
                      onClick={() =>
                        onAnalyzeRace(
                          selectedSummary.latest_season,
                          selectedSummary.latest_round
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      <span>Analyze Latest Race in Predictor</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Spec Strip */}
                <div className="mt-4 grid grid-cols-3 gap-2.5 border-t pt-4">
                  <div>
                    <p className="text-[11px] text-[var(--text-muted)]">Circuit Length</p>
                    <p className="mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                      {detail.length_km.toFixed(3)} km
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[var(--text-muted)]">Corners</p>
                    <p className="mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                      {detail.corners} turns
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[var(--text-muted)]">Official Lap Record</p>
                    <p className="mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                      {detail.lap_record.time}
                    </p>
                    <p className="truncate text-[10px] text-[var(--text-muted)]">
                      {detail.lap_record.driver} ({detail.lap_record.year})
                    </p>
                  </div>
                </div>
              </div>

              {/* 2. Track DNA KPIs */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="pit-card p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <Flag className="h-3.5 w-3.5 text-[#22C55E]" />
                    Pole-to-Win
                  </div>
                  <p className="mono-num mt-1.5 text-lg font-extrabold text-[var(--text-primary)]">
                    {detail.pole_to_win_pct.toFixed(0)}%
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {detail.races_count} races (2018–26)
                  </p>
                </div>

                <div className="pit-card p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <Flame className="h-3.5 w-3.5 text-[#F59E0B]" />
                    Avg DNF Rate
                  </div>
                  <p className="mono-num mt-1.5 text-lg font-extrabold text-[var(--text-primary)]">
                    {detail.avg_dnf_rate.toFixed(1)}%
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    Retirements / grid
                  </p>
                </div>

                <div className="pit-card p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <Gauge className="h-3.5 w-3.5 text-[#38BDF8]" />
                    Avg Winner Grid
                  </div>
                  <p className="mono-num mt-1.5 text-lg font-extrabold text-[var(--text-primary)]">
                    P{detail.avg_winner_grid.toFixed(1)}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    Mean winning start
                  </p>
                </div>

                <div className="pit-card p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <Zap className="h-3.5 w-3.5 text-[#E10600]" />
                    Biggest Charge
                  </div>
                  {detail.biggest_charge ? (
                    <>
                      <p className="mono-num mt-1.5 text-lg font-extrabold text-[var(--status-positive)]">
                        +{detail.biggest_charge.positions_gained}
                      </p>
                      <p className="truncate text-[10px] text-[var(--text-muted)]">
                        {detail.biggest_charge.driver_code} P{detail.biggest_charge.grid}→P
                        {detail.biggest_charge.finish_position} ({detail.biggest_charge.season})
                      </p>
                    </>
                  ) : (
                    <p className="mono-num mt-1.5 text-lg font-bold text-[var(--text-muted)]">
                      —
                    </p>
                  )}
                </div>
              </div>

              {/* 3. Most Wins Here (Drivers & Constructors) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Top Drivers */}
                <div className="pit-card p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Trophy className="h-4 w-4" style={{ color: 'var(--podium-gold)' }} />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Most Wins — Drivers
                    </h4>
                  </div>
                  <div className="space-y-2.5">
                    {detail.top_drivers.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No race results yet.</p>
                    ) : (
                      detail.top_drivers.map((d) => {
                        const color = getTeamColor(d.constructor_id, null);
                        const maxWins = Math.max(detail.top_drivers[0]?.wins || 1, 1);
                        return (
                          <div key={d.driver_id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-2">
                                <span
                                  className="h-3.5 w-1 rounded-full"
                                  style={{ backgroundColor: color }}
                                />
                                <span className="mono-num font-bold text-[var(--text-primary)]">
                                  {d.driver_code}
                                </span>
                                <span className="truncate text-[var(--text-secondary)]">
                                  {d.driver_name}
                                </span>
                              </div>
                              <span className="mono-num font-bold text-[var(--text-primary)]">
                                {d.wins}W · {d.podiums}P
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max((d.wins / maxWins) * 100, 12)}%`,
                                  backgroundColor: color,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Top Constructors */}
                <div className="pit-card p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Award className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Most Wins — Constructors
                    </h4>
                  </div>
                  <div className="space-y-2.5">
                    {detail.top_constructors.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No race results yet.</p>
                    ) : (
                      detail.top_constructors.map((c) => {
                        const color = getTeamColor(c.constructor_id, c.constructor_name);
                        const maxWins = Math.max(detail.top_constructors[0]?.wins || 1, 1);
                        return (
                          <div key={c.constructor_id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-2">
                                <span
                                  className="h-3.5 w-1 rounded-full"
                                  style={{ backgroundColor: color }}
                                />
                                <span className="truncate font-semibold text-[var(--text-primary)]">
                                  {c.constructor_name}
                                </span>
                              </div>
                              <span className="mono-num font-bold text-[var(--text-primary)]">
                                {c.wins}W · {c.podiums}P
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max((c.wins / maxWins) * 100, 12)}%`,
                                  backgroundColor: color,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* 4. Fastest Qualifying Laps */}
              {detail.fastest_quali_laps.length > 0 && (
                <div className="pit-card p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Timer className="h-4 w-4" style={{ color: 'var(--status-info)' }} />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Fastest Qualifying Laps (2018–2026)
                    </h4>
                  </div>
                  <div className="space-y-1.5">
                    {detail.fastest_quali_laps.map((lap, idx) => {
                      const color = getTeamColor(lap.constructor_id, null);
                      return (
                        <div
                          key={`${lap.season}-${lap.driver_code}-${idx}`}
                          className="flex items-center justify-between rounded-md px-3 py-1.5 text-xs"
                          style={{ backgroundColor: 'var(--bg-surface)' }}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="mono-num w-5 text-[var(--text-muted)]">
                              #{idx + 1}
                            </span>
                            <span
                              className="h-3.5 w-1 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            <span className="mono-num font-bold text-[var(--text-primary)]">
                              {lap.driver_code}
                            </span>
                            <span className="text-[var(--text-secondary)]">
                              {lap.driver_name}
                            </span>
                            <span className="mono-num rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                              {lap.season}
                            </span>
                          </div>
                          <span className="mono-num font-bold text-[var(--status-info)]">
                            {lap.lap_time_str}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 5. Interesting Facts */}
              {detail.facts.length > 0 && (
                <div className="pit-card p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Sparkles className="h-4 w-4" style={{ color: 'var(--status-warning)' }} />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Circuit Facts &amp; Insights
                    </h4>
                  </div>
                  <ul className="space-y-2">
                    {detail.facts.map((fact, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-md p-2.5 text-xs leading-relaxed text-[var(--text-secondary)]"
                        style={{ backgroundColor: 'var(--bg-surface)' }}
                      >
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: 'var(--accent-primary)' }}
                        />
                        <span>{fact}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 6. Recent Winners Table */}
              {detail.recent_winners.length > 0 && (
                <div className="pit-card overflow-hidden">
                  <div className="border-b px-4 py-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Recent Grand Prix Winners
                    </h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr
                          className="border-b text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                          style={{ backgroundColor: 'var(--bg-surface)' }}
                        >
                          <th className="px-4 py-2.5">Season</th>
                          <th className="px-3 py-2.5">Winner</th>
                          <th className="px-3 py-2.5">Constructor</th>
                          <th className="px-3 py-2.5 text-center">Grid</th>
                          <th className="px-4 py-2.5 text-center">Pole</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {detail.recent_winners.map((w) => {
                          const color = getTeamColor(w.constructor_id, w.constructor_name);
                          return (
                            <tr
                              key={`${w.season}-${w.round}`}
                              className="transition-colors hover:bg-[var(--bg-card-hover)]"
                            >
                              <td className="mono-num px-4 py-2 font-bold text-[var(--text-primary)]">
                                {w.season}
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="h-3.5 w-1 rounded-full"
                                    style={{ backgroundColor: color }}
                                  />
                                  <span className="mono-num font-bold text-[var(--text-primary)]">
                                    {w.winner_code}
                                  </span>
                                  <span className="truncate text-[var(--text-secondary)]">
                                    {w.winner_name}
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-2 text-[var(--text-secondary)]">
                                {w.constructor_name}
                              </td>
                              <td className="mono-num px-3 py-2 text-center font-semibold text-[var(--text-primary)]">
                                P{w.grid ?? '—'}
                              </td>
                              <td className="mono-num px-4 py-2 text-center font-semibold text-[var(--text-muted)]">
                                {w.pole_sitter_code ?? '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
