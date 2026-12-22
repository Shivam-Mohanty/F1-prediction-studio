"""Strict walk-forward seasonal backtester comparing ML model vs Qualifying/Grid baseline."""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import pandas as pd

from ..config import CACHE_DIR, HISTORY_PARQUET
from .features import FEATURE_COLS, build_feature_table
from .model import (
    DEFAULT_MONTE_CARLO_SIMS,
    estimate_residual_std,
    make_regressor,
    simulate_race_probabilities,
)


def _spearman_corr(x: np.ndarray, y: np.ndarray) -> float:
    """Compute Spearman rank correlation using pure NumPy/Pandas."""
    if len(x) < 2:
        return 0.0
    rx = pd.Series(x).rank(method="average").to_numpy(dtype=float)
    ry = pd.Series(y).rank(method="average").to_numpy(dtype=float)
    sx = np.std(rx)
    sy = np.std(ry)
    if sx == 0.0 or sy == 0.0:
        return 0.0
    return float(np.corrcoef(rx, ry)[0, 1])


def _driver_label(row: pd.Series) -> str:
    code = str(row.get("driver_code", "") or "").strip()
    if code and code.lower() != "nan":
        return code
    return str(row.get("driver_name", row.get("driver_id", "")))


def run_backtest(season: int, force_recompute: bool = False) -> dict[str, Any]:
    """Run strict walk-forward backtest for a season and cache results to JSON.

    For every completed round r in `season`, fits a fresh model on all races
    strictly before (season, r) and evaluates both the ML model and a naive
    Qualifying/Grid baseline.
    """
    season = int(season)
    if not HISTORY_PARQUET.exists():
        raise FileNotFoundError(
            f"Historical dataset not found at {HISTORY_PARQUET}. Run ingestion first."
        )

    cache_path = CACHE_DIR / f"backtest_{season}.json"
    if cache_path.exists() and not force_recompute:
        with cache_path.open("r", encoding="utf-8") as fh:
            return json.load(fh)

    raw_df = pd.read_parquet(HISTORY_PARQUET)
    feat_df = build_feature_table(raw_df)

    season_df = feat_df[
        (feat_df["season"] == season) & (feat_df["finish_position"].notna())
    ].copy()
    if season_df.empty:
        raise KeyError(f"No completed races found for season {season}")

    rounds = sorted(int(r) for r in season_df["round"].unique())

    # Accumulators for model & baseline metrics
    model_winner_hits: list[float] = []
    model_podium_overlaps: list[int] = []
    model_maes: list[float] = []
    model_briers: list[float] = []
    model_spearmans: list[float] = []

    base_winner_hits: list[float] = []
    base_podium_overlaps: list[int] = []
    base_maes: list[float] = []
    base_briers: list[float] = []
    base_spearmans: list[float] = []

    races_out: list[dict[str, Any]] = []

    for r in rounds:
        prior_df = feat_df[
            (
                (feat_df["season"] < season)
                | ((feat_df["season"] == season) & (feat_df["round"] < r))
            )
            & feat_df["finish_position"].notna()
        ]
        test_df = season_df[season_df["round"] == r].copy().reset_index(drop=True)
        if test_df.empty or len(prior_df) < 40:
            continue

        classified_prior = prior_df[~prior_df["is_dnf"].fillna(False).astype(bool)]
        train_df = classified_prior if len(classified_prior) >= 40 else prior_df

        X_train = train_df[FEATURE_COLS]
        y_train = train_df["finish_position"].to_numpy(dtype=float)

        model = make_regressor(random_state=42)
        model.fit(X_train, y_train)

        # Estimate residual std on recent classified training window
        recent_n = min(len(train_df), 400)
        recent_preds = model.predict(X_train.iloc[-recent_n:])
        residual_std = estimate_residual_std(y_train[-recent_n:], recent_preds)
        base_dnf_rate = float(prior_df["is_dnf"].fillna(False).astype(bool).mean())

        X_test = test_df[FEATURE_COLS]
        mu_test = model.predict(X_test)

        expected_pos, win_prob, _podium_prob, _points_prob = (
            simulate_race_probabilities(
                pred_positions=mu_test,
                driver_dnf_rates=test_df["driver_dnf_rate_10"].to_numpy(dtype=float),
                constructor_dnf_rates=test_df["constructor_dnf_rate_10"].to_numpy(
                    dtype=float
                ),
                base_dnf_rate=base_dnf_rate,
                residual_std=residual_std,
                wet_race=False,
                dnf_risk_multiplier=1.0,
                driver_pos_gain=test_df["driver_pos_gain_5"].to_numpy(dtype=float),
                seed=42 + season * 100 + r,
                n_sims=DEFAULT_MONTE_CARLO_SIMS,
            )
        )

        actual_pos = test_df["finish_position"].to_numpy(dtype=float)
        actual_win = (actual_pos == 1).astype(float)
        labels = [_driver_label(row) for _, row in test_df.iterrows()]

        # Actual order
        actual_order = np.argsort(actual_pos)
        actual_winner = labels[int(actual_order[0])]
        actual_podium = [labels[int(i)] for i in actual_order[:3]]

        # Model order (by expected_pos asc, tie-break by win_prob desc)
        model_order = np.lexsort((-win_prob, expected_pos))
        pred_winner = labels[int(model_order[0])]
        pred_podium = [labels[int(i)] for i in model_order[:3]]

        winner_correct = bool(pred_winner == actual_winner)
        podium_overlap = int(len(set(pred_podium) & set(actual_podium)))
        race_mae = float(np.mean(np.abs(expected_pos - actual_pos)))
        race_brier = float(np.mean((win_prob - actual_win) ** 2))
        race_spearman = _spearman_corr(expected_pos, actual_pos)

        model_winner_hits.append(1.0 if winner_correct else 0.0)
        model_podium_overlaps.append(podium_overlap)
        model_maes.append(race_mae)
        model_briers.append(race_brier)
        model_spearmans.append(race_spearman)

        # Qualifying / Grid Baseline
        grid_pos = test_df["grid"].to_numpy(dtype=float)
        base_order = np.argsort(grid_pos, kind="mergesort")
        base_winner = labels[int(base_order[0])]
        base_podium = [labels[int(i)] for i in base_order[:3]]
        base_win_prob = np.zeros(len(test_df), dtype=float)
        base_win_prob[int(base_order[0])] = 1.0

        base_winner_hits.append(1.0 if base_winner == actual_winner else 0.0)
        base_podium_overlaps.append(int(len(set(base_podium) & set(actual_podium))))
        base_maes.append(float(np.mean(np.abs(grid_pos - actual_pos))))
        base_briers.append(float(np.mean((base_win_prob - actual_win) ** 2)))
        base_spearmans.append(_spearman_corr(grid_pos, actual_pos))

        races_out.append(
            {
                "round": int(r),
                "race_name": str(test_df.iloc[0]["race_name"]),
                "predicted_winner": pred_winner,
                "actual_winner": actual_winner,
                "winner_correct": winner_correct,
                "predicted_podium": pred_podium,
                "actual_podium": actual_podium,
                "podium_overlap": podium_overlap,
                "mae": round(race_mae, 3),
            }
        )

    if not races_out:
        raise ValueError(
            f"Not enough prior historical data to walk-forward backtest season {season}."
        )

    result: dict[str, Any] = {
        "season": season,
        "rounds_evaluated": len(races_out),
        "model": {
            "winner_accuracy": round(float(np.mean(model_winner_hits)), 4),
            "podium_overlap_avg": round(float(np.mean(model_podium_overlaps)), 4),
            "mae_position": round(float(np.mean(model_maes)), 4),
            "brier_score_win": round(float(np.mean(model_briers)), 4),
            "spearman_corr_avg": round(float(np.mean(model_spearmans)), 4),
        },
        "baseline": {
            "winner_accuracy": round(float(np.mean(base_winner_hits)), 4),
            "podium_overlap_avg": round(float(np.mean(base_podium_overlaps)), 4),
            "mae_position": round(float(np.mean(base_maes)), 4),
            "brier_score_win": round(float(np.mean(base_briers)), 4),
            "spearman_corr_avg": round(float(np.mean(base_spearmans)), 4),
        },
        "races": races_out,
    }

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    with cache_path.open("w", encoding="utf-8") as fh:
        json.dump(result, fh, indent=2)

    return result

