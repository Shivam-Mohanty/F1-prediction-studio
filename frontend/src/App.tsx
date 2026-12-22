import { useEffect, useMemo, useRef, useState } from 'react';
import { f1Api } from './api/client';
import { Navbar } from './components/Navbar';
import { RaceSelector } from './components/RaceSelector';
import { ErrorBanner } from './components/StatusViews';
import { ORBIT_FONTS } from './components/ui/orbit-fonts';
import { BacktestPage } from './pages/BacktestPage';
import { GlobePage } from './pages/GlobePage';
import { HeroPage } from './pages/HeroPage';
import { PredictorPage } from './pages/PredictorPage';
import { TelemetryPage } from './pages/TelemetryPage';
import type { ActiveTab, HealthResponse, RaceSummary } from './types/f1';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('hero');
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
    <>
      <style>{ORBIT_FONTS}</style>
      {activeTab === 'hero' ? (
        <HeroPage onNavigate={(target) => setActiveTab(target)} />
      ) : (
        <div className="pit-bg-grid flex min-h-screen flex-col bg-black text-white">
          <Navbar
            activeTab={activeTab}
            onTabChange={setActiveTab}
            selectedSeason={selectedSeason}
            activeRace={activeRaceSummary}
            health={health}
          />

          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
            {bootError && (
              <div className="mb-6">
                <ErrorBanner
                  title="Backend Connection Issue"
                  message={bootError}
                />
              </div>
            )}

            {(activeTab === 'predictor' || activeTab === 'telemetry') && (
              <RaceSelector
                seasons={seasons}
                selectedSeason={selectedSeason}
                onSeasonChange={setSelectedSeason}
                races={races}
                selectedRound={selectedRound}
                onRoundChange={setSelectedRound}
                loadingRaces={loadingRaces}
              />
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

          <footer className="border-t border-white/[0.06] py-5 text-center text-xs text-zinc-500">
            Apex° F1 Prediction &amp; Telemetry Studio • Post-Qualifying ML &amp; Circuit Analytics
          </footer>
        </div>
      )}
    </>
  );
}
