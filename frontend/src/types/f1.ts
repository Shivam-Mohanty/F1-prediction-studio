export interface HealthResponse {
  status: string;
  data_ready: boolean;
  model_ready: boolean;
}

export interface SeasonsResponse {
  seasons: number[];
}

export interface RaceSummary {
  season: number;
  round: number;
  race_name: string;
  circuit_id: string;
  circuit_name: string;
  country: string;
  race_date: string;
  has_results: boolean;
  has_quali: boolean;
}

export interface RaceEntry {
  driver_id: string;
  driver_code: string;
  driver_name: string;
  constructor_id: string;
  constructor_name: string;
  grid: number | null;
  quali_position: number | null;
  quali_gap_pct: number | null;
  finish_position: number | null;
  points: number | null;
  status: string | null;
  is_dnf: boolean;
}

export interface RaceDetail {
  season: number;
  round: number;
  race_name: string;
  circuit_id: string;
  circuit_name: string;
  country: string;
  race_date: string;
  entries: RaceEntry[];
}

export interface PredictionFactor {
  feature: string;
  label: string;
  impact: number;
}

export interface DriverPrediction {
  driver_id: string;
  driver_code: string;
  driver_name: string;
  constructor_id: string;
  constructor_name: string;
  grid: number | null;
  predicted_rank: number;
  expected_position: number;
  win_prob: number;
  podium_prob: number;
  points_prob: number;
  actual_position: number | null;
  factors: PredictionFactor[];
}

export interface SimulationConditions {
  wet_race: boolean;
  dnf_risk_multiplier: number;
  grid_overrides: Record<string, number>;
}

export interface PredictionResponse {
  season: number;
  round: number;
  race_name: string;
  circuit_name: string;
  race_date: string;
  conditions: SimulationConditions;
  predictions: DriverPrediction[];
}

export interface SimulateRequest {
  grid_overrides: Record<string, number>;
  wet_race: boolean;
  dnf_risk_multiplier: number;
}

export interface BacktestMetrics {
  winner_accuracy: number;
  podium_overlap_avg: number;
  mae_position: number;
  brier_score_win: number;
  spearman_corr_avg: number;
}

export interface BacktestRaceResult {
  round: number;
  race_name: string;
  predicted_winner: string;
  actual_winner: string;
  winner_correct: boolean;
  predicted_podium: string[];
  actual_podium: string[];
  podium_overlap: number;
  mae: number;
}

export interface BacktestResponse {
  season: number;
  rounds_evaluated: number;
  model: BacktestMetrics;
  baseline: BacktestMetrics;
  races: BacktestRaceResult[];
}

/* Telemetry Types */
export interface TelemetryDriver {
  driver_code: string;
  driver_name: string;
  constructor_name: string;
  team_color: string;
  fastest_lap_ms: number | null;
  fastest_lap_str: string | null;
}

export interface TelemetryDriversResponse {
  season: number;
  round: number;
  session: string;
  race_name: string;
  drivers: TelemetryDriver[];
}

export interface TelemetryCompareDriverInfo {
  code: string;
  name: string;
  team: string;
  color: string;
  lap_time_ms: number;
  lap_time_str: string;
}

export interface TelemetryCompareResponse {
  season: number;
  round: number;
  session: string;
  race_name: string;
  driver1: TelemetryCompareDriverInfo;
  driver2: TelemetryCompareDriverInfo;
  lap_delta_ms: number;
  distance: number[];
  d1_speed: number[];
  d2_speed: number[];
  d1_throttle: number[];
  d2_throttle: number[];
  d1_brake: number[];
  d2_brake: number[];
  delta_s: number[];
}

export interface TireStint {
  driver_code: string;
  team_color: string;
  stint_number: number;
  compound: string;
  lap_start: number;
  lap_end: number;
  lap_count: number;
}

export interface PaceLap {
  driver_code: string;
  team_color: string;
  lap_number: number;
  lap_time_s: number;
  compound: string;
  tyre_life: number | null;
}

export interface TelemetryPaceResponse {
  season: number;
  round: number;
  session: string;
  race_name: string;
  stints: TireStint[];
  laps: PaceLap[];
}

/* Circuit Globe Analytics Types */
export interface CircuitTopWinner {
  driver_id: string;
  driver_code: string;
  driver_name: string;
  constructor_id: string;
  wins: number;
}

export interface CircuitSummary {
  circuit_id: string;
  circuit_name: string;
  country: string;
  locality: string;
  lat: number;
  lng: number;
  track_type: 'Permanent' | 'Street' | 'Hybrid' | string;
  length_km: number;
  corners: number;
  races_count: number;
  latest_season: number;
  latest_round: number;
  latest_race_name: string;
  top_winner: CircuitTopWinner | null;
  pole_to_win_pct: number;
  avg_dnf_rate: number;
}

export interface CircuitListResponse {
  circuits: CircuitSummary[];
}

export interface CircuitLapRecord {
  time: string;
  driver: string;
  year: number;
}

export interface CircuitBiggestCharge {
  season: number;
  driver_code: string;
  driver_name: string;
  constructor_id: string;
  grid: number;
  finish_position: number;
  positions_gained: number;
}

export interface CircuitTopDriver {
  driver_id: string;
  driver_code: string;
  driver_name: string;
  constructor_id: string;
  wins: number;
  podiums: number;
  avg_finish: number;
}

export interface CircuitTopConstructor {
  constructor_id: string;
  constructor_name: string;
  wins: number;
  podiums: number;
}

export interface CircuitFastestQualiLap {
  season: number;
  driver_code: string;
  driver_name: string;
  constructor_id: string;
  lap_time_ms: number;
  lap_time_str: string;
}

export interface CircuitRecentWinner {
  season: number;
  round: number;
  race_name: string;
  race_date: string;
  winner_code: string;
  winner_name: string;
  constructor_id: string;
  constructor_name: string;
  grid: number | null;
  pole_sitter_code: string | null;
}

export interface CircuitDetailResponse {
  circuit_id: string;
  circuit_name: string;
  country: string;
  locality: string;
  lat: number;
  lng: number;
  track_type: 'Permanent' | 'Street' | 'Hybrid' | string;
  length_km: number;
  corners: number;
  first_gp: number;
  lap_record: CircuitLapRecord;
  races_count: number;
  pole_to_win_pct: number;
  avg_dnf_rate: number;
  avg_winner_grid: number;
  biggest_charge: CircuitBiggestCharge | null;
  top_drivers: CircuitTopDriver[];
  top_constructors: CircuitTopConstructor[];
  fastest_quali_laps: CircuitFastestQualiLap[];
  recent_winners: CircuitRecentWinner[];
  facts: string[];
}

export type ActiveTab = 'hero' | 'predictor' | 'telemetry' | 'backtest' | 'globe';
