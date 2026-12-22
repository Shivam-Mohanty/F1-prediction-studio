import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flag,
  MapPin,
  Search,
} from 'lucide-react';
import type { RaceSummary } from '../types/f1';

interface RaceSelectorProps {
  seasons: number[];
  selectedSeason: number;
  onSeasonChange: (season: number) => void;
  races: RaceSummary[];
  selectedRound: number | null;
  onRoundChange: (round: number) => void;
  loadingRaces: boolean;
}

export function RaceSelector({
  seasons,
  selectedSeason,
  onSeasonChange,
  races,
  selectedRound,
  onRoundChange,
  loadingRaces,
}: RaceSelectorProps) {
  const [seasonOpen, setSeasonOpen] = useState(false);
  const [raceOpen, setRaceOpen] = useState(false);
  const [raceQuery, setRaceQuery] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Close popovers on outside click or Escape key
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setSeasonOpen(false);
        setRaceOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSeasonOpen(false);
        setRaceOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Focus search input when opening Grand Prix popover
  useEffect(() => {
    if (raceOpen) {
      setRaceQuery('');
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [raceOpen]);

  const currentIndex = useMemo(
    () => races.findIndex((r) => r.round === selectedRound),
    [races, selectedRound]
  );

  const activeRace = currentIndex >= 0 ? races[currentIndex] : null;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < races.length - 1;

  const filteredRaces = useMemo(() => {
    const q = raceQuery.trim().toLowerCase();
    if (!q) return races;
    return races.filter(
      (r) =>
        r.race_name.toLowerCase().includes(q) ||
        r.circuit_name.toLowerCase().includes(q) ||
        r.country.toLowerCase().includes(q) ||
        `r${r.round}`.includes(q) ||
        `round ${r.round}`.includes(q)
    );
  }, [races, raceQuery]);

  return (
    <div
      ref={containerRef}
      className="editorial-card relative z-30 mb-7 flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-4 sm:py-3"
    >
      {/* Left Group: Custom Season Pill + Custom Grand Prix Track Selector */}
      <div className="flex flex-1 flex-wrap items-center gap-2.5 sm:gap-3">
        {/* 1. Season Pill Dropdown */}
        <div className="relative">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={seasonOpen}
            onClick={() => {
              setSeasonOpen((o) => !o);
              setRaceOpen(false);
            }}
            className={`group flex cursor-pointer items-center gap-2.5 rounded-full border px-4 py-2.5 text-left transition-all duration-200 ${
              seasonOpen
                ? 'border-white/30 bg-white/[0.1] text-white shadow-[0_0_24px_-8px_rgba(255,255,255,0.28)]'
                : 'border-white/[0.12] bg-[#0C0D12] text-white hover:border-white/25 hover:bg-white/[0.06]'
            }`}
          >
            <Calendar className="h-4 w-4 text-zinc-400 transition-colors group-hover:text-white" />
            <div className="flex items-baseline gap-1.5">
              <span className="mono-num text-sm font-bold tracking-tight text-white">
                {selectedSeason}
              </span>
              <span className="text-xs font-medium text-zinc-400">Season</span>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-zinc-400 transition-transform duration-200 ${
                seasonOpen ? 'rotate-180 text-white' : ''
              }`}
            />
          </button>

          {seasonOpen && (
            <div
              role="listbox"
              aria-label="Select F1 Season"
              className="animate-popover-in absolute top-full left-0 z-50 mt-2.5 w-[256px] rounded-3xl border border-white/[0.12] bg-[#0A0B0F]/98 p-3.5 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
            >
              <div className="mb-2.5 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Championship Year
                </span>
                <span className="mono-num text-[10px] text-zinc-500">
                  {seasons.length} eras
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {seasons.map((yr) => {
                  const active = yr === selectedSeason;
                  return (
                    <button
                      key={yr}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onSeasonChange(yr);
                        setSeasonOpen(false);
                      }}
                      className={`mono-num cursor-pointer rounded-full py-2 text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5 ${
                        active
                          ? 'bg-white text-black shadow-[0_4px_16px_-4px_rgba(255,255,255,0.5)]'
                          : 'border border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:border-white/20 hover:bg-white/[0.09] hover:text-white'
                      }`}
                    >
                      {yr}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 2. Grand Prix / Track Pill Dropdown */}
        <div className="relative min-w-[240px] flex-1 sm:max-w-[480px]">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={raceOpen}
            disabled={loadingRaces || races.length === 0}
            onClick={() => {
              setRaceOpen((o) => !o);
              setSeasonOpen(false);
            }}
            className={`group flex w-full cursor-pointer items-center justify-between gap-3 rounded-full border px-4 py-2 text-left transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
              raceOpen
                ? 'border-white/30 bg-white/[0.1] shadow-[0_0_28px_-8px_rgba(225,6,0,0.35)]'
                : 'border-white/[0.12] bg-[#0C0D12] hover:border-white/25 hover:bg-white/[0.06]'
            }`}
          >
            <div
              key={`${selectedSeason}-${selectedRound ?? 'none'}`}
              className="animate-race-swap flex min-w-0 items-center gap-3"
            >
              <span
                className="mono-num flex h-7 shrink-0 items-center justify-center rounded-full px-2.5 text-[11px] font-bold tracking-wider text-white"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  boxShadow: '0 0 14px -2px rgba(225, 6, 0, 0.55)',
                }}
              >
                R{String(activeRace?.round ?? 1).padStart(2, '0')}
              </span>
              <div className="min-w-0">
                <p className="font-editorial truncate text-base leading-tight font-medium text-white sm:text-[17px]">
                  {activeRace
                    ? activeRace.race_name
                    : loadingRaces
                      ? 'Loading calendar...'
                      : 'Select Grand Prix'}
                </p>
                <p className="truncate text-[11px] text-zinc-400">
                  {activeRace
                    ? `${activeRace.circuit_name} • ${activeRace.country}`
                    : `${selectedSeason} FIA Formula 1 Calendar`}
                </p>
              </div>
            </div>

            <ChevronDown
              className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                raceOpen ? 'rotate-180 text-white' : ''
              }`}
            />
          </button>

          {raceOpen && (
            <div
              role="listbox"
              aria-label="Select Grand Prix"
              className="animate-popover-in absolute top-full left-0 z-50 mt-2.5 w-full min-w-[320px] rounded-3xl border border-white/[0.12] bg-[#0A0B0F]/98 p-3 shadow-[0_28px_72px_-16px_rgba(0,0,0,0.96)] backdrop-blur-2xl sm:w-[440px]"
            >
              {/* Search Bar */}
              <div className="relative mb-2.5">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={raceQuery}
                  onChange={(e) => setRaceQuery(e.target.value)}
                  placeholder="Search Grand Prix, circuit, or country..."
                  className="w-full rounded-full border border-white/[0.1] bg-white/[0.04] py-2 pr-4 pl-9 text-xs text-white placeholder-zinc-500 focus:border-white/25 focus:outline-none"
                />
              </div>

              <div className="mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <span>{selectedSeason} World Championship</span>
                <span className="mono-num">{filteredRaces.length} rounds</span>
              </div>

              {/* Scrollable Rounds List */}
              <div className="max-h-[340px] space-y-1 overflow-y-auto pr-1">
                {filteredRaces.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    No Grands Prix match &ldquo;{raceQuery}&rdquo;.
                  </p>
                ) : (
                  filteredRaces.map((race) => {
                    const active = race.round === selectedRound;
                    return (
                      <button
                        key={race.round}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onRoundChange(race.round);
                          setRaceOpen(false);
                        }}
                        className={`group flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left transition-all duration-150 ${
                          active
                            ? 'bg-white text-black shadow-sm'
                            : 'text-zinc-200 hover:translate-x-0.5 hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`mono-num rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              active
                                ? 'bg-black text-white'
                                : 'bg-white/[0.08] text-zinc-300 group-hover:bg-white/[0.14]'
                            }`}
                          >
                            R{String(race.round).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`truncate text-xs font-semibold ${
                                active ? 'text-black' : 'text-white'
                              }`}
                            >
                              {race.race_name}
                            </p>
                            <p
                              className={`flex items-center gap-1 truncate text-[11px] ${
                                active ? 'text-zinc-700' : 'text-zinc-400'
                              }`}
                            >
                              <MapPin className="h-3 w-3 shrink-0 opacity-70" />
                              <span className="truncate">
                                {race.circuit_name} • {race.country}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              race.has_results
                                ? active
                                  ? 'bg-emerald-600/15 text-emerald-800'
                                  : 'bg-emerald-500/12 text-emerald-400'
                                : active
                                  ? 'bg-amber-600/15 text-amber-800'
                                  : 'bg-amber-500/12 text-amber-400'
                            }`}
                          >
                            {race.has_results ? 'Final' : 'Upcoming'}
                          </span>
                          {active && <Check className="h-3.5 w-3.5 text-black" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Group: Tactile Prev / Next Round Stepper */}
      <div className="flex items-center gap-2">
        {activeRace && (
          <div className="hidden items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[11px] text-zinc-400 md:flex">
            <Flag className="h-3 w-3 text-[#E10600]" />
            <span className="mono-num">
              {currentIndex + 1} / {races.length}
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous Round"
            disabled={!hasPrev}
            onClick={() => hasPrev && onRoundChange(races[currentIndex - 1].round)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-[#0C0D12] text-white transition-all duration-150 hover:scale-105 hover:border-white/30 hover:bg-white/[0.08] active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:scale-100"
            title="Previous Grand Prix"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next Round"
            disabled={!hasNext}
            onClick={() => hasNext && onRoundChange(races[currentIndex + 1].round)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-[#0C0D12] text-white transition-all duration-150 hover:scale-105 hover:border-white/30 hover:bg-white/[0.08] active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:scale-100"
            title="Next Grand Prix"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
