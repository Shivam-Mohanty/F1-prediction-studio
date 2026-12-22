"""End-to-end verification tests for Phase 1 (Data Pipeline) and Phase 2 (ML + FastAPI)."""

from __future__ import annotations

import json

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.config import HISTORY_PARQUET, MODEL_PATH, RACES_JSON
from app.main import app
from app.ml.backtest import run_backtest
from app.ml.features import FEATURE_COLS, build_feature_table
from app.ml.model import predict_race

client = TestClient(app)


# ---------------------------------------------------------------------------
# 1. Data Pipeline Verification
# ---------------------------------------------------------------------------


def test_cache_files_exist_and_non_empty() -> None:
    assert HISTORY_PARQUET.exists(), f"Missing {HISTORY_PARQUET}"
    assert RACES_JSON.exists(), f"Missing {RACES_JSON}"
    assert MODEL_PATH.exists(), f"Missing {MODEL_PATH}"

    df = pd.read_parquet(HISTORY_PARQUET)
    assert not df.empty, "f1_history.parquet is empty"

    with RACES_JSON.open("r", encoding="utf-8") as fh:
        races = json.load(fh)
    assert isinstance(races, list) and len(races) > 0, "races.json is empty"


def test_history_parquet_schema_and_data_quality() -> None:
    df = pd.read_parquet(HISTORY_PARQUET)

    required_cols = {
        "season",
        "round",
        "race_name",
        "circuit_id",
        "circuit_name",
        "country",
        "race_date",
        "driver_id",
        "driver_code",
        "driver_name",
        "constructor_id",
        "constructor_name",
        "grid",
        "quali_position",
        "quali_gap_pct",
        "finish_position",
        "points",
        "status",
        "is_dnf",
    }
    missing = required_cols - set(df.columns)
    assert not missing, f"Missing required columns in f1_history.parquet: {missing}"

    seasons = sorted(int(s) for s in df["season"].unique())
    assert min(seasons) <= 2018, f"Expected data starting 2018, got min season {min(seasons)}"
    assert max(seasons) >= 2024, f"Expected recent seasons >= 2024, got max season {max(seasons)}"
    assert len(seasons) >= 7, f"Expected at least 7 seasons (2018+), got {seasons}"

    # is_dnf must be boolean
    assert pd.api.types.is_bool_dtype(df["is_dnf"]), (
        f"Expected is_dnf to be bool dtype, got {df['is_dnf'].dtype}"
    )

    # Grid positions must be valid positive integers: 1..20 for 2018-2025 (10 teams) and 1..22 for 2026+ (11 teams)
    assert df["grid"].notna().all(), "grid column contains NaNs"
    assert int(df["grid"].min()) >= 1, f"Invalid minimum grid position: {df['grid'].min()}"
    pre_2026 = df[df["season"] <= 2025]
    assert int(pre_2026["grid"].max()) <= 20, (
        f"Pre-2026 grid position exceeds 20: max_grid={pre_2026['grid'].max()}"
    )
    assert int(df["grid"].max()) <= 22, f"Grid position exceeds 22: max_grid={df['grid'].max()}"

    # No duplicate (season, round, driver_id) rows
    dupes = df.duplicated(subset=["season", "round", "driver_id"]).sum()
    assert dupes == 0, f"Found {dupes} duplicate (season, round, driver_id) rows"


def test_races_json_matches_seasons() -> None:
    with RACES_JSON.open("r", encoding="utf-8") as fh:
        races = json.load(fh)

    seasons = sorted({int(r["season"]) for r in races})
    assert 2018 in seasons
    assert 2024 in seasons
    assert 2025 in seasons
    for r in races[:10]:
        for key in ("season", "round", "race_name", "circuit_id", "circuit_name", "country", "race_date"):
            assert key in r, f"Missing key '{key}' in races.json entry: {r}"


# ---------------------------------------------------------------------------
# 2. ML Feature Leakage, Calibration, and What-If Simulation
# ---------------------------------------------------------------------------


def test_zero_data_leakage_future_and_same_race() -> None:
    df = pd.read_parquet(HISTORY_PARQUET)
    # Use 2023-2025 subset for fast, thorough leakage verification
    sub = df[df["season"].isin([2023, 2024, 2025])].copy().reset_index(drop=True)
    assert not sub.empty

    baseline_feats = build_feature_table(sub)

    # Corrupt a future race (2025 round 10) finish_position, points, and is_dnf
    target_season, target_round = 2025, 10
    corrupted = sub.copy()
    mask_target = (corrupted["season"] == target_season) & (corrupted["round"] == target_round)
    assert mask_target.any(), "Target race 2025 R10 not found in dataset"

    corrupted.loc[mask_target, "finish_position"] = 20.0
    corrupted.loc[mask_target, "points"] = 999.0
    corrupted.loc[mask_target, "is_dnf"] = True

    corrupted_feats = build_feature_table(corrupted)

    # All races strictly before (2025, 10) AND the pre-race features of (2025, 10) itself must be identical
    prior_or_same = (sub["season"] < target_season) | (
        (sub["season"] == target_season) & (sub["round"] <= target_round)
    )

    for col in FEATURE_COLS:
        a = baseline_feats.loc[prior_or_same, col].reset_index(drop=True)
        b = corrupted_feats.loc[prior_or_same, col].reset_index(drop=True)
        pd.testing.assert_series_equal(
            a,
            b,
            check_exact=False,
            rtol=1e-12,
            atol=1e-12,
            obj=f"Leakage detected in feature '{col}'",
        )


def test_prediction_calibration_and_explainability() -> None:
    pred = predict_race(2025, 1)
    entries = pred["predictions"]
    assert len(entries) >= 15

    win_sum = sum(d["win_prob"] for d in entries)
    podium_sum = sum(d["podium_prob"] for d in entries)
    points_sum = sum(d["points_prob"] for d in entries)

    assert 0.95 <= win_sum <= 1.05, f"win_prob sum out of calibration bounds: {win_sum}"
    assert 2.85 <= podium_sum <= 3.15, f"podium_prob sum out of calibration bounds: {podium_sum}"
    assert 9.50 <= points_sum <= 10.50, f"points_prob sum out of calibration bounds: {points_sum}"

    for d in entries:
        assert 0.0 <= d["win_prob"] <= 1.0
        assert 0.0 <= d["podium_prob"] <= 1.0
        assert 0.0 <= d["points_prob"] <= 1.0
        assert d["win_prob"] <= d["podium_prob"] + 1e-4
        assert d["podium_prob"] <= d["points_prob"] + 1e-4
        assert isinstance(d["factors"], list) and len(d["factors"]) > 0
        for f in d["factors"]:
            assert "feature" in f and "label" in f and "impact" in f
            assert isinstance(f["impact"], (int, float))


def test_what_if_grid_override_and_conditions() -> None:
    base = predict_race(2025, 1)
    base_by_id = {d["driver_id"]: d for d in base["predictions"]}

    p1_driver = next(d for d in base["predictions"] if d["grid"] == 1)
    p1_id = p1_driver["driver_id"]
    p1_base_win = p1_driver["win_prob"]

    # Dropping P1 driver to P15 must strictly lower their win_prob
    sim_grid = predict_race(2025, 1, grid_overrides={p1_id: 15})
    sim_by_id = {d["driver_id"]: d for d in sim_grid["predictions"]}
    assert sim_by_id[p1_id]["grid"] == 15
    assert sim_by_id[p1_id]["win_prob"] < p1_base_win, (
        f"Expected P1->P15 to lower win_prob for {p1_id}: "
        f"base={p1_base_win}, sim={sim_by_id[p1_id]['win_prob']}"
    )
    # Grid positions remain unique after override
    sim_grids = sorted(d["grid"] for d in sim_grid["predictions"])
    assert sim_grids == list(range(1, len(sim_grids) + 1))

    # Toggling wet_race=True changes probabilities cleanly and stays calibrated
    sim_wet = predict_race(2025, 1, wet_race=True)
    wet_by_id = {d["driver_id"]: d for d in sim_wet["predictions"]}
    assert 0.95 <= sum(d["win_prob"] for d in sim_wet["predictions"]) <= 1.05
    assert 2.85 <= sum(d["podium_prob"] for d in sim_wet["predictions"]) <= 3.15
    wet_diffs = [
        abs(wet_by_id[did]["win_prob"] - base_by_id[did]["win_prob"])
        for did in base_by_id
    ]
    assert max(wet_diffs) > 0.0, "wet_race=True did not change any driver's win_prob"

    # Toggling dnf_risk_multiplier=2.0 changes probabilities cleanly and stays calibrated
    sim_dnf = predict_race(2025, 1, dnf_risk_multiplier=2.0)
    dnf_by_id = {d["driver_id"]: d for d in sim_dnf["predictions"]}
    assert 0.95 <= sum(d["win_prob"] for d in sim_dnf["predictions"]) <= 1.05
    assert 2.85 <= sum(d["podium_prob"] for d in sim_dnf["predictions"]) <= 3.15
    dnf_diffs = [
        abs(dnf_by_id[did]["expected_position"] - base_by_id[did]["expected_position"])
        for did in base_by_id
    ]
    assert max(dnf_diffs) > 0.0, "dnf_risk_multiplier=2.0 did not change expected positions"


# ---------------------------------------------------------------------------
# 3. Backtest Verification
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("season", [2024, 2025])
def test_backtest_metrics_and_structure(season: int) -> None:
    res = run_backtest(season, force_recompute=False)
    assert res["season"] == season
    assert res["rounds_evaluated"] >= 15
    assert len(res["races"]) == res["rounds_evaluated"]

    for key in ("model", "baseline"):
        m = res[key]
        assert 0.0 <= m["winner_accuracy"] <= 1.0
        assert 0.0 <= m["podium_overlap_avg"] <= 3.0
        assert m["mae_position"] >= 0.0
        assert 0.0 <= m["brier_score_win"] <= 1.0

    for race in res["races"]:
        for field in (
            "round",
            "race_name",
            "predicted_winner",
            "actual_winner",
            "winner_correct",
            "predicted_podium",
            "actual_podium",
            "podium_overlap",
            "mae",
        ):
            assert field in race
        assert len(race["predicted_podium"]) == 3
        assert len(race["actual_podium"]) == 3
        assert 0 <= race["podium_overlap"] <= 3


# ---------------------------------------------------------------------------
# 4. FastAPI Endpoints Verification (TestClient)
# ---------------------------------------------------------------------------


def test_api_health() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["data_ready"] is True
    assert body["model_ready"] is True


def test_api_seasons_and_races() -> None:
    resp = client.get("/api/seasons")
    assert resp.status_code == 200
    seasons = resp.json()["seasons"]
    assert len(seasons) >= 7
    assert seasons == sorted(seasons, reverse=True)
    assert 2018 in seasons and 2025 in seasons

    resp_races = client.get("/api/races/2025")
    assert resp_races.status_code == 200
    races = resp_races.json()
    assert len(races) >= 20
    assert races[0]["season"] == 2025
    assert races[0]["round"] == 1

    resp_detail = client.get("/api/races/2025/1")
    assert resp_detail.status_code == 200
    detail = resp_detail.json()
    assert detail["season"] == 2025
    assert detail["round"] == 1
    assert len(detail["entries"]) >= 15


def test_api_predict_and_simulate() -> None:
    resp = client.get("/api/predict/2025/1")
    assert resp.status_code == 200
    data = resp.json()
    assert data["season"] == 2025
    assert data["round"] == 1
    preds = data["predictions"]
    assert 0.95 <= sum(p["win_prob"] for p in preds) <= 1.05
    assert 2.85 <= sum(p["podium_prob"] for p in preds) <= 3.15

    p1 = next(p for p in preds if p["grid"] == 1)
    sim_resp = client.post(
        "/api/predict/2025/1/simulate",
        json={
            "grid_overrides": {p1["driver_id"]: 15},
            "wet_race": True,
            "dnf_risk_multiplier": 2.0,
        },
    )
    assert sim_resp.status_code == 200
    sim_data = sim_resp.json()
    assert sim_data["conditions"]["wet_race"] is True
    assert sim_data["conditions"]["dnf_risk_multiplier"] == 2.0
    sim_p1 = next(p for p in sim_data["predictions"] if p["driver_id"] == p1["driver_id"])
    assert sim_p1["grid"] == 15
    assert sim_p1["win_prob"] < p1["win_prob"]


def test_api_backtest() -> None:
    resp = client.get("/api/backtest/2025")
    assert resp.status_code == 200
    body = resp.json()
    assert body["season"] == 2025
    assert body["rounds_evaluated"] >= 20
    assert "model" in body and "baseline" in body
    assert len(body["races"]) == body["rounds_evaluated"]


def test_api_invalid_season_or_round_returns_404() -> None:
    assert client.get("/api/races/1900").status_code == 404
    assert client.get("/api/races/2025/99").status_code == 404
    assert client.get("/api/predict/2025/99").status_code == 404
    assert (
        client.post(
            "/api/predict/2025/99/simulate",
            json={"grid_overrides": {}, "wet_race": False, "dnf_risk_multiplier": 1.0},
        ).status_code
        == 404
    )
    assert client.get("/api/backtest/1900").status_code == 404
