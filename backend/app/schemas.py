from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str = "ok"
    data_ready: bool
    model_ready: bool


class SeasonsResponse(BaseModel):
    seasons: list[int]


class RaceSummary(BaseModel):
    model_config = ConfigDict(extra="allow")

    season: int
    round: int
    race_name: str
    circuit_id: str
    circuit_name: str
    country: str
    race_date: str
    has_results: bool = True
    has_quali: bool = True


class DriverEntry(BaseModel):
    driver_id: str
    driver_code: str
    driver_name: str
    constructor_id: str
    constructor_name: str
    grid: int
    quali_position: int | None = None
    quali_gap_pct: float | None = None
    finish_position: int | None = None
    points: float = 0.0
    status: str = ""
    is_dnf: bool = False


class RaceDetailResponse(BaseModel):
    season: int
    round: int
    race_name: str
    circuit_id: str
    circuit_name: str
    country: str
    race_date: str
    entries: list[DriverEntry]


class FactorItem(BaseModel):
    model_config = ConfigDict(extra="allow")

    feature: str
    label: str
    impact: float


class DriverPrediction(BaseModel):
    model_config = ConfigDict(extra="allow")

    driver_id: str
    driver_code: str
    driver_name: str
    constructor_id: str
    constructor_name: str
    grid: int
    predicted_rank: int
    expected_position: float
    win_prob: float
    podium_prob: float
    points_prob: float
    actual_position: int | None = None
    factors: list[FactorItem] = Field(default_factory=list)


class PredictResponse(BaseModel):
    model_config = ConfigDict(extra="allow")

    season: int
    round: int
    race_name: str
    circuit_name: str
    race_date: str
    conditions: dict[str, Any] = Field(default_factory=dict)
    predictions: list[DriverPrediction]


class SimulateRequest(BaseModel):
    grid_overrides: dict[str, int] = Field(default_factory=dict)
    wet_race: bool = False
    dnf_risk_multiplier: float = Field(default=1.0, ge=0.0, le=5.0)


class BacktestMetrics(BaseModel):
    model_config = ConfigDict(extra="allow")

    winner_accuracy: float
    podium_overlap_avg: float
    mae_position: float
    brier_score_win: float
    spearman_corr_avg: float | None = None


class BacktestRaceItem(BaseModel):
    model_config = ConfigDict(extra="allow")

    round: int
    race_name: str
    predicted_winner: str
    actual_winner: str
    winner_correct: bool
    predicted_podium: list[str]
    actual_podium: list[str]
    podium_overlap: int
    mae: float


class BacktestResponse(BaseModel):
    model_config = ConfigDict(extra="allow")

    season: int
    rounds_evaluated: int | None = None
    model: BacktestMetrics | None = None
    baseline: BacktestMetrics | None = None
    races: list[BacktestRaceItem] = Field(default_factory=list)


class TelemetryDriverItem(BaseModel):
    driver_code: str
    driver_name: str
    constructor_name: str
    team_color: str
    fastest_lap_ms: float | None = None
    fastest_lap_str: str | None = None


class SessionDriversResponse(BaseModel):
    season: int
    round: int
    session: str
    race_name: str
    drivers: list[TelemetryDriverItem]


class CompareDriverInfo(BaseModel):
    code: str
    name: str
    team: str
    color: str
    lap_time_ms: float
    lap_time_str: str


class LapComparisonResponse(BaseModel):
    season: int
    round: int
    session: str
    race_name: str
    driver1: CompareDriverInfo
    driver2: CompareDriverInfo
    lap_delta_ms: float
    distance: list[float]
    d1_speed: list[float]
    d2_speed: list[float]
    d1_throttle: list[float]
    d2_throttle: list[float]
    d1_brake: list[float]
    d2_brake: list[float]
    delta_s: list[float]


class TireStintItem(BaseModel):
    driver_code: str
    team_color: str
    stint_number: int
    compound: str
    lap_start: int
    lap_end: int
    lap_count: int


class PaceLapItem(BaseModel):
    driver_code: str
    team_color: str
    lap_number: int
    lap_time_s: float
    compound: str
    tyre_life: int | None = None


class SessionPaceResponse(BaseModel):
    season: int
    round: int
    session: str
    race_name: str
    stints: list[TireStintItem]
    laps: list[PaceLapItem]


class CircuitLapRecord(BaseModel):
    time: str
    driver: str
    year: int


class CircuitTopWinner(BaseModel):
    driver_id: str
    driver_code: str
    driver_name: str
    constructor_id: str
    wins: int


class CircuitSummary(BaseModel):
    circuit_id: str
    circuit_name: str
    country: str
    locality: str
    lat: float
    lng: float
    track_type: str
    length_km: float
    corners: int
    races_count: int
    latest_season: int
    latest_round: int
    latest_race_name: str
    top_winner: CircuitTopWinner | None = None
    pole_to_win_pct: float
    avg_dnf_rate: float


class CircuitListResponse(BaseModel):
    circuits: list[CircuitSummary]


class CircuitBiggestCharge(BaseModel):
    season: int
    driver_code: str
    driver_name: str
    constructor_id: str
    grid: int
    finish_position: int
    positions_gained: int


class CircuitDriverStat(BaseModel):
    driver_id: str
    driver_code: str
    driver_name: str
    constructor_id: str
    wins: int
    podiums: int
    avg_finish: float


class CircuitConstructorStat(BaseModel):
    constructor_id: str
    constructor_name: str
    wins: int
    podiums: int


class CircuitQualiLap(BaseModel):
    season: int
    driver_code: str
    driver_name: str
    constructor_id: str
    lap_time_ms: float
    lap_time_str: str


class CircuitRecentWinner(BaseModel):
    season: int
    round: int
    race_name: str
    race_date: str
    winner_code: str
    winner_name: str
    constructor_id: str
    constructor_name: str
    grid: int
    pole_sitter_code: str | None = None


class CircuitDetailResponse(BaseModel):
    circuit_id: str
    circuit_name: str
    country: str
    locality: str
    lat: float
    lng: float
    track_type: str
    length_km: float
    corners: int
    first_gp: int
    lap_record: CircuitLapRecord
    latest_season: int
    latest_round: int
    latest_race_name: str
    races_count: int
    pole_to_win_pct: float
    avg_dnf_rate: float
    avg_winner_grid: float
    biggest_charge: CircuitBiggestCharge | None = None
    top_drivers: list[CircuitDriverStat]
    top_constructors: list[CircuitConstructorStat]
    fastest_quali_laps: list[CircuitQualiLap]
    recent_winners: list[CircuitRecentWinner]
    facts: list[str]
