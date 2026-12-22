import { useEffect, useMemo, useRef, useState } from 'react';
import { f1Api } from './api/client';
import { Navbar } from './components/Navbar';
import { ErrorBanner } from './components/StatusViews';
import { BacktestPage } from './pages/BacktestPage';
import { GlobePage } from './pages/GlobePage';
import { PredictorPage } from './pages/PredictorPage';
import { TelemetryPage } from './pages/TelemetryPage';
import type { ActiveTab, HealthResponse, RaceSummary } from './types/f1';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('predictor');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [seasons, setSeasons] = useState<number[]>([2025, 2024]);
  const [selectedSeason, setSelectedSeason] = useState<number>(2025);
  const [races, setRaces] = useState<RaceSummary[]>([]);
  const [selectedRound, setSelectedRound] = useState<number | null>(null);
  const [loadingRaces, setLoadingRaces] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const pendingRoundRef = useRef<number | null>(null);

  // Initial bootstrap: health + available seasons
  useEffect(() => {
    const controller = new AbortController();
    const bootstrap = async () => {
      try {
        const [healthRes, seasonsRes] = await Promise.all([
          f1Api.getHealth(controller.signal),
          f1Api.getSeasons(controller.signal),
        ]);
        setHealth(healthRes);
        if (seasonsRes.seasons.length > 0) {
          setSeasons(seasonsRes.seasons);
          // Default to 2025 (rich completed season) if available, otherwise latest
          const preferred = seasonsRes.seasons.includes(2025)
            ? 2025
            : seasonsRes.seasons[0];
          setSelectedSeason(preferred);
        }
        setBootError(null);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setBootError(
          (err as Error).message ||
            'Cannot reach F1 Prediction backend API at /api.'
        );
      }
    };
    bootstrap();
    return () => controller.abort();
  }, []);

  // Load races whenever selectedSeason changes
  useEffect(() => {
    const controller = new AbortController();
    const loadRaces = async () => {
      setLoadingRaces(true);
      try {
        const list = await f1Api.getRaces(selectedSeason, controller.signal);
        setRaces(list);
        if (list.length > 0) {
          // Honor deep-link round from GlobePage if pending
          if (
            pendingRoundRef.current !== null &&
            list.some((r) => r.round === pendingRoundRef.current)
          ) {
            setSelectedRound(pendingRoundRef.current);
            pendingRoundRef.current = null;
          } else {
            // Prefer Round 1 if completed (2025 R1 is pre-cached for instant telemetry), else first race
            const completed = list.filter((r) => r.has_results);
            const defaultRace = completed.length > 0 ? completed[0] : list[0];
            setSelectedRound(defaultRace.round);
          }
        } else {
          setSelectedRound(null);
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setRaces([]);
        setSelectedRound(null);
      } finally {
        setLoadingRaces(false);
      }
    };
    loadRaces();
    return () => controller.abort();
  }, [selectedSeason]);

  const activeRaceSummary = useMemo(
    () => races.find((r) => r.round === selectedRound),
    [races, selectedRound]
  );

  const handleAnalyzeRace = (season: number, round: number) => {
    if (season === selectedSeason) {
      setSelectedRound(round);
    } else {
      pendingRoundRef.current = round;
      setSelectedSeason(season);
    }
    setActiveTab('predictor');
  };

  return (
    <div className="pit-bg-grid flex min-h-screen flex-col">
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        seasons={seasons}
        selectedSeason={selectedSeason}
        onSeasonChange={setSelectedSeason}
        races={races}
        selectedRound={selectedRound}
        onRoundChange={setSelectedRound}
        health={health}
        loadingRaces={loadingRaces}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {bootError && (
          <div className="mb-6">
            <ErrorBanner
              title="Backend Connection Issue"
              message={bootError}
            />
          </div>
        )}

        {activeTab === 'predictor' && (
          <PredictorPage
            season={selectedSeason}
            round={selectedRound}
            raceSummary={activeRaceSummary}
          />
        )}

        {activeTab === 'telemetry' && (
          <TelemetryPage
            season={selectedSeason}
            round={selectedRound}
            raceSummary={activeRaceSummary}
          />
        )}

        {activeTab === 'backtest' && (
          <BacktestPage
            seasons={seasons}
            selectedSeason={selectedSeason}
            onSeasonChange={setSelectedSeason}
          />
        )}

        {activeTab === 'globe' && (
          <GlobePage onAnalyzeRace={handleAnalyzeRace} />
        )}
      </main>

      <footer
        className="border-t py-4 text-center text-xs text-[var(--text-muted)]"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        F1 Prediction &amp; Telemetry Studio • Pit-Wall Analytics Engine
      </footer>
    </div>
  );
}
