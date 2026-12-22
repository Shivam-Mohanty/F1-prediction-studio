import { Activity, BarChart3, Calendar, Flag, Globe, Trophy } from 'lucide-react';
import type { ActiveTab, HealthResponse, RaceSummary } from '../types/f1';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  seasons: number[];
  selectedSeason: number;
  onSeasonChange: (season: number) => void;
  races: RaceSummary[];
  selectedRound: number | null;
  onRoundChange: (round: number) => void;
  health: HealthResponse | null;
  loadingRaces: boolean;
}

const TABS: { id: ActiveTab; label: string; icon: typeof Trophy }[] = [
  { id: 'predictor', label: 'Race Predictor', icon: Trophy },
  { id: 'telemetry', label: 'Telemetry & Pace', icon: Activity },
  { id: 'backtest', label: 'Model Backtest', icon: BarChart3 },
  { id: 'globe', label: 'Circuit Globe', icon: Globe },
];

export function Navbar({
  activeTab,
  onTabChange,
  seasons,
  selectedSeason,
  onSeasonChange,
  races,
  selectedRound,
  onRoundChange,
  health,
  loadingRaces,
}: NavbarProps) {
  const isHealthy = health?.status === 'ok' && health?.model_ready;

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'rgba(11, 14, 20, 0.88)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Top F1 Racing Red Accent Bar */}
      <div
        className="h-[3px] w-full"
        style={{
          background:
            'linear-gradient(90deg, var(--accent-primary) 0%, #ff4d4d 35%, rgba(225,6,0,0.15) 100%)',
        }}
      />

      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Brand Title */}
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-lg font-extrabold tracking-tight text-white shadow-sm"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            F1
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)] sm:text-lg">
                F1 Prediction &amp; Telemetry Studio
              </h1>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: isHealthy
                    ? 'var(--status-positive-soft)'
                    : 'var(--status-warning-soft)',
                  color: isHealthy ? 'var(--status-positive)' : 'var(--status-warning)',
                }}
                title={
                  isHealthy
                    ? 'Backend API & ML Model Ready'
                    : 'Connecting to backend API...'
                }
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: isHealthy
                      ? 'var(--status-positive)'
                      : 'var(--status-warning)',
                  }}
                />
                {isHealthy ? 'LIVE' : 'SYNC'}
              </span>
            </div>
            <p className="hidden text-xs text-[var(--text-muted)] sm:block">
              Pit-Wall Analytics • Gradient Boosted Win Probabilities &amp; FastF1 Telemetry
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Primary views"
          className="flex items-center gap-1 rounded-lg p-1"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm"
                style={{
                  backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Global Season & Grand Prix Selectors */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span className="sr-only">Season</span>
            <select
              aria-label="Season"
              value={selectedSeason}
              onChange={(e) => onSeasonChange(Number(e.target.value))}
              className="pit-input mono-num cursor-pointer px-2.5 py-1.5 text-xs font-semibold sm:text-sm"
            >
              {seasons.map((yr) => (
                <option key={yr} value={yr} className="bg-[#0e131c] text-white">
                  {yr}
                </option>
              ))}
            </select>
          </label>

          {activeTab !== 'backtest' && activeTab !== 'globe' && (
            <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Flag className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span className="sr-only">Grand Prix</span>
              <select
                aria-label="Grand Prix"
                value={selectedRound ?? ''}
                disabled={loadingRaces || races.length === 0}
                onChange={(e) => onRoundChange(Number(e.target.value))}
                className="pit-input max-w-[230px] cursor-pointer truncate px-2.5 py-1.5 text-xs font-medium sm:max-w-[280px] sm:text-sm"
              >
                {races.length === 0 ? (
                  <option value="">Loading races...</option>
                ) : (
                  races.map((race) => (
                    <option
                      key={race.round}
                      value={race.round}
                      className="bg-[#0e131c] text-white"
                    >
                      R{String(race.round).padStart(2, '0')} • {race.race_name}
                      {race.has_results ? '' : ' (Upcoming)'}
                    </option>
                  ))
                )}
              </select>
            </label>
          )}
        </div>
      </div>
    </header>
  );
}
