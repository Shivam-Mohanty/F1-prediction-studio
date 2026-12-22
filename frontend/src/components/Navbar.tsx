import { Activity, BarChart3, Globe, Trophy } from 'lucide-react';
import type { ActiveTab, HealthResponse, RaceSummary } from '../types/f1';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  selectedSeason: number;
  activeRace?: RaceSummary;
  health: HealthResponse | null;
}

const TABS: { id: ActiveTab; label: string; icon: typeof Trophy }[] = [
  { id: 'predictor', label: 'Race Predictor', icon: Trophy },
  { id: 'telemetry', label: 'Telemetry & Race', icon: Activity },
  { id: 'backtest', label: 'Model Backtest', icon: BarChart3 },
  { id: 'globe', label: 'Circuit Globe', icon: Globe },
];

export function Navbar({
  activeTab,
  onTabChange,
  selectedSeason,
  activeRace,
  health,
}: NavbarProps) {
  const isHealthy = health?.status === 'ok' && health?.model_ready;

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-black/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Left: Apex° Editorial Wordmark — click returns to Hero Page */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onTabChange('hero')}
            title="Return to Apex° F1 Studio Home"
            className="group flex cursor-pointer items-baseline gap-0.5 text-left transition-opacity hover:opacity-85"
          >
            <span className="text-[22px] font-semibold tracking-[-0.035em] text-white">
              Apex
            </span>
            <sup
              className="relative -top-1.5 text-sm font-bold"
              style={{ color: 'var(--accent-primary)' }}
            >
              °
            </sup>
          </button>

          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase"
            style={{
              backgroundColor: isHealthy
                ? 'rgba(34, 197, 94, 0.1)'
                : 'rgba(245, 158, 11, 0.1)',
              borderColor: isHealthy
                ? 'rgba(34, 197, 94, 0.25)'
                : 'rgba(245, 158, 11, 0.25)',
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

        {/* Center: Floating Pill Island */}
        <nav
          aria-label="Primary studio views"
          className="flex flex-wrap items-center gap-1 rounded-full border border-white/[0.1] bg-[#0C0D12] p-1 shadow-[0_8px_24px_-10px_rgba(0,0,0,0.85)]"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition-all sm:text-[13px] ${
                  active
                    ? 'bg-white font-semibold text-black shadow-sm'
                    : 'font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Sleek Current-Weekend Status Indicator Pill */}
        <button
          type="button"
          onClick={() => onTabChange('predictor')}
          title="Jump to active Grand Prix prediction"
          className="hidden cursor-pointer items-center gap-2 rounded-full border border-white/[0.1] bg-[#0C0D12] px-3.5 py-1.5 text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white lg:inline-flex"
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          />
          <span className="mono-num font-semibold text-white">
            {selectedSeason}
            {activeRace ? ` • R${String(activeRace.round).padStart(2, '0')}` : ''}
          </span>
          {activeRace && (
            <span className="max-w-[140px] truncate text-zinc-400">
              {activeRace.country}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
