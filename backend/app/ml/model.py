"""Post-qualifying F1 race predictor, Monte Carlo probability calibrator, and What-If simulator."""

from __future__ import annotations

from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

from ..config import HISTORY_PARQUET, MODEL_PATH
from .features import FEATURE_COLS, FEATURE_LABELS, build_feature_table

DEFAULT_MONTE_CARLO_SIMS = 5000

# Module-level caches invalidated automatically on file mtime change
_MODEL_CACHE: dict[str, Any] = {"mtime": None, "artifact": None}
_FEATURE_CACHE: dict[str, Any] = {"mtime": None, "df": None}


def make_regressor(random_state: int = 42) -> HistGradientBoostingRegressor:
    """Create the standard HistGradientBoostingRegressor for F1 finish prediction."""
    return HistGradientBoostingRegressor(
        max_iter=150,
        learning_rate=0.04,
        max_depth=4,
        min_samples_leaf=30,
        l2_regularization=5.0,
        random_state=random_state,
    )


def estimate_residual_std(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Estimate race finishing position noise standard deviation for classified finishers."""
    residuals = y_true - y_pred
    if len(residuals) < 5:
        return 2.6
    std = float(np.std(residuals, ddof=1))
    return float(np.clip(std, 1.8, 4.0))


def _load_history_df() -> pd.DataFrame:
    if not HISTORY_PARQUET.exists():
        raise FileNotFoundError(
            f"Historical dataset not found at {HISTORY_PARQUET}. Run ingestion first."
        )
    return pd.read_parquet(HISTORY_PARQUET)


def _get_cached_feature_table() -> pd.DataFrame:
    if not HISTORY_PARQUET.exists():
        raise FileNotFoundError(
            f"Historical dataset not found at {HISTORY_PARQUET}. Run ingestion first."
        )
    mtime = HISTORY_PARQUET.stat().st_mtime
    if _FEATURE_CACHE["mtime"] != mtime or _FEATURE_CACHE["df"] is None:
        raw_df = pd.read_parquet(HISTORY_PARQUET)
        _FEATURE_CACHE["df"] = build_feature_table(raw_df)
        _FEATURE_CACHE["mtime"] = mtime
    return _FEATURE_CACHE["df"]


def _get_cached_artifact() -> dict[str, Any]:
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Trained model not found at {MODEL_PATH}. Run train_and_save_model() first."
        )
    mtime = MODEL_PATH.stat().st_mtime
    if _MODEL_CACHE["mtime"] != mtime or _MODEL_CACHE["artifact"] is None:
        _MODEL_CACHE["artifact"] = joblib.load(MODEL_PATH)
        _MODEL_CACHE["mtime"] = mtime
    return _MODEL_CACHE["artifact"]


def simulate_race_probabilities(
    pred_positions: np.ndarray,
    driver_dnf_rates: np.ndarray,
    constructor_dnf_rates: np.ndarray,
    base_dnf_rate: float,
    residual_std: float,
    wet_race: bool = False,
    dnf_risk_multiplier: float = 1.0,
    driver_pos_gain: np.ndarray | None = None,
    seed: int = 42,
    n_sims: int = DEFAULT_MONTE_CARLO_SIMS,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Run vectorized Monte Carlo draws to produce calibrated race probabilities.

    Returns (expected_position, win_prob, podium_prob, points_prob) where:
    - sum(win_prob) == 1.0
    - sum(podium_prob) == min(3.0, n_drivers)
    - sum(points_prob) == min(10.0, n_drivers)
    """
    mu = np.asarray(pred_positions, dtype=float).copy()
    n_drivers = len(mu)
    if n_drivers == 0:
        empty = np.array([], dtype=float)
        return empty, empty, empty, empty

    drv_dnf = np.where(
        np.isnan(driver_dnf_rates), base_dnf_rate, driver_dnf_rates
    ).astype(float)
    ctor_dnf = np.where(
        np.isnan(constructor_dnf_rates), base_dnf_rate, constructor_dnf_rates
    ).astype(float)

    p_dnf = 0.4 * drv_dnf + 0.4 * ctor_dnf + 0.2 * float(base_dnf_rate)
    p_dnf = p_dnf * max(float(dnf_risk_multiplier), 0.0)

    sigma = float(residual_std)
    if wet_race:
        sigma *= 1.45
        p_dnf *= 1.35
        # Slight wet-weather racecraft adjustment favoring drivers who gain positions
        if driver_pos_gain is not None:
            gain = np.where(np.isnan(driver_pos_gain), 0.0, driver_pos_gain)
            gain_centered = gain - np.mean(gain)
            mu = mu - 0.15 * np.clip(gain_centered, -4.0, 4.0)

    p_dnf = np.clip(p_dnf, 0.0 if dnf_risk_multiplier == 0.0 else 0.01, 0.85)

    rng = np.random.default_rng(seed)
    noise = rng.normal(loc=0.0, scale=sigma, size=(n_sims, n_drivers))
    sim_scores = mu[None, :] + noise

    dnf_mask = rng.random(size=(n_sims, n_drivers)) < p_dnf[None, :]
    if np.any(dnf_mask):
        dnf_penalties = 100.0 + rng.uniform(0.0, 20.0, size=(n_sims, n_drivers))
        sim_scores = np.where(dnf_mask, dnf_penalties, sim_scores)

    order = np.argsort(sim_scores, axis=1)
    ranks = np.empty_like(order)
    row_idx = np.arange(n_sims)[:, None]
    ranks[row_idx, order] = np.arange(1, n_drivers + 1)

    expected_pos = ranks.mean(axis=0)
    win_prob = (ranks == 1).mean(axis=0)
    podium_prob = (ranks <= 3).mean(axis=0)
    points_prob = (ranks <= 10).mean(axis=0)
    return expected_pos, win_prob, podium_prob, points_prob


def apply_grid_overrides(
    race_df: pd.DataFrame,
    grid_overrides: dict[str, int] | None,
) -> tuple[pd.DataFrame, dict[str, int]]:
    """Apply What-If grid overrides cleanly without duplicate grid slots.

    Accepts driver_id or driver_code keys (case-insensitive) mapped to 1-indexed
    target grid positions. Remaining drivers are re-ordered into open slots
    preserving their original relative grid order.
    """
    out = race_df.copy().reset_index(drop=True)
    if not grid_overrides:
        return out, {}

    n_drivers = len(out)
    # Build lookup from lowercase driver_id and driver_code -> row index
    id_to_idx: dict[str, int] = {}
    for idx, row in out.iterrows():
        d_id = str(row["driver_id"]).strip().lower()
        d_code = str(row["driver_code"]).strip().lower()
        if d_id:
            id_to_idx[d_id] = int(idx)
        if d_code:
            id_to_idx[d_code] = int(idx)

    # Current relative order by grid then driver_id
    base_order = (
        out.assign(_row=np.arange(n_drivers))
        .sort_values(["grid", "driver_id"], kind="mergesort")["_row"]
        .tolist()
    )

    slots: list[int | None] = [None] * n_drivers
    placed: set[int] = set()
    applied: dict[str, int] = {}

    for key, raw_pos in grid_overrides.items():
        norm_key = str(key).strip().lower()
        if norm_key not in id_to_idx:
            continue
        row_idx = id_to_idx[norm_key]
        if row_idx in placed:
            continue
        target = int(np.clip(int(raw_pos), 1, n_drivers)) - 1
        # If target slot is taken, pick nearest free slot
        if slots[target] is not None:
            free_slots = [i for i, v in enumerate(slots) if v is None]
            target = min(free_slots, key=lambda i: abs(i - target))
        slots[target] = row_idx
        placed.add(row_idx)
        applied[str(key)] = target + 1

    if not placed:
        return out, {}

    remaining = [idx for idx in base_order if idx not in placed]
    rem_iter = iter(remaining)
    for i in range(n_drivers):
        if slots[i] is None:
            slots[i] = next(rem_iter)

    new_grid = np.empty(n_drivers, dtype=int)
    for grid_pos_0, row_idx in enumerate(slots):
        assert row_idx is not None
        new_grid[row_idx] = grid_pos_0 + 1

    out["grid"] = new_grid
    return out, applied


def compute_driver_factors(
    model: HistGradientBoostingRegressor,
    X_race: pd.DataFrame,
    mu_full: np.ndarray,
    feature_medians: dict[str, float],
    top_k: int = 4,
) -> list[list[dict[str, Any]]]:
    """Compute per-driver explainability factors via field-baseline ablation.

    Positive impact means the feature helps the driver finish higher (closer to P1);
    negative impact means the feature pushes the driver lower in the order.
    """
    n_drivers = len(X_race)
    n_features = len(FEATURE_COLS)
    if n_drivers == 0:
        return []

    # Field baseline: race median for each feature, falling back to training median
    baseline_vals: dict[str, float] = {}
    for col in FEATURE_COLS:
        col_vals = X_race[col].dropna()
        if len(col_vals) > 0:
            baseline_vals[col] = float(col_vals.median())
        else:
            baseline_vals[col] = float(feature_medians.get(col, np.nan))

    # Build a single batched matrix of (n_features * n_drivers) rows for fast prediction
    base_array = X_race[FEATURE_COLS].to_numpy(dtype=float)
    batch = np.tile(base_array, (n_features, 1))
    for f_idx, col in enumerate(FEATURE_COLS):
        start = f_idx * n_drivers
        end = start + n_drivers
        batch[start:end, f_idx] = baseline_vals[col]

    batch_df = pd.DataFrame(batch, columns=FEATURE_COLS)
    mu_ablated = model.predict(batch_df).reshape(n_features, n_drivers)

    # impact > 0 means removing driver's feature value worsens (increases) predicted position
    impacts = mu_ablated - mu_full[None, :]  # shape (n_features, n_drivers)

    all_factors: list[list[dict[str, Any]]] = []
    for d_idx in range(n_drivers):
        drv_impacts = impacts[:, d_idx]
        top_indices = np.argsort(-np.abs(drv_impacts))[:top_k]
        factors = [
            {
                "feature": FEATURE_COLS[f_idx],
                "label": FEATURE_LABELS.get(FEATURE_COLS[f_idx], FEATURE_COLS[f_idx]),
                "impact": round(float(drv_impacts[f_idx]), 2),
            }
            for f_idx in top_indices
        ]
        all_factors.append(factors)
    return all_factors


def train_and_save_model(df: pd.DataFrame | None = None) -> dict[str, Any]:
    """Train HistGradientBoostingRegressor on full leak-free history and save artifact."""
    raw_df = df.copy() if df is not None else _load_history_df()
    feat_df = build_feature_table(raw_df)

    completed_df = feat_df[feat_df["finish_position"].notna()].copy()
    if completed_df.empty:
        raise ValueError("No completed races with finish_position available for training.")

    # Train expected-pace regressor on classified finishers so DNFs are not
    # double-counted (DNF risk is modeled explicitly in Monte Carlo simulation).
    classified_df = completed_df[~completed_df["is_dnf"].fillna(False).astype(bool)].copy()
    train_df = classified_df if len(classified_df) >= 40 else completed_df

    X = train_df[FEATURE_COLS]
    y = train_df["finish_position"].to_numpy(dtype=float)

    # Estimate out-of-sample residual std using most recent season as holdout when available
    seasons = sorted(int(s) for s in completed_df["season"].unique())
    if len(seasons) >= 2:
        val_season = seasons[-1]
        tr_mask = train_df["season"] < val_season
        va_mask = train_df["season"] == val_season
        if tr_mask.sum() >= 100 and va_mask.sum() >= 20:
            val_model = make_regressor(random_state=42)
            val_model.fit(X.loc[tr_mask], y[tr_mask.to_numpy()])
            val_preds = val_model.predict(X.loc[va_mask])
            residual_std = estimate_residual_std(y[va_mask.to_numpy()], val_preds)
        else:
            residual_std = 2.6
    else:
        residual_std = 2.6

    model = make_regressor(random_state=42)
    model.fit(X, y)
    train_preds = model.predict(X)
    train_mae = float(np.mean(np.abs(y - train_preds)))

    base_dnf_rate = float(completed_df["is_dnf"].fillna(False).astype(bool).mean())
    feature_medians = {
        col: float(X[col].median()) if X[col].notna().any() else 0.0
        for col in FEATURE_COLS
    }

    artifact: dict[str, Any] = {
        "model": model,
        "feature_cols": list(FEATURE_COLS),
        "residual_std": residual_std,
        "base_dnf_rate": base_dnf_rate,
        "feature_medians": feature_medians,
        "trained_rows": int(len(train_df)),
        "seasons": seasons,
        "train_mae": round(train_mae, 4),
    }

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, MODEL_PATH)

    # Refresh cache
    _MODEL_CACHE["artifact"] = artifact
    _MODEL_CACHE["mtime"] = MODEL_PATH.stat().st_mtime

    return {
        "model_path": str(MODEL_PATH),
        "trained_rows": artifact["trained_rows"],
        "seasons": seasons,
        "residual_std": round(residual_std, 4),
        "base_dnf_rate": round(base_dnf_rate, 4),
        "train_mae": artifact["train_mae"],
    }


def predict_race(
    season: int,
    round_num: int,
    grid_overrides: dict[str, int] | None = None,
    wet_race: bool = False,
    dnf_risk_multiplier: float = 1.0,
) -> dict[str, Any]:
    """Predict race outcome probabilities and per-driver explainability factors."""
    artifact = _get_cached_artifact()
    feat_df = _get_cached_feature_table()

    race_df = feat_df[
        (feat_df["season"] == int(season)) & (feat_df["round"] == int(round_num))
    ].copy()
    if race_df.empty:
        raise KeyError(f"Race not found: season={season}, round={round_num}")

    race_df, applied_overrides = apply_grid_overrides(race_df, grid_overrides)

    model: HistGradientBoostingRegressor = artifact["model"]
    residual_std = float(artifact["residual_std"])
    base_dnf_rate = float(artifact["base_dnf_rate"])
    feature_medians: dict[str, float] = artifact.get("feature_medians", {})

    X_race = race_df[FEATURE_COLS]
    mu_full = model.predict(X_race)

    seed = 42 + int(season) * 100 + int(round_num)
    expected_pos, win_prob, podium_prob, points_prob = simulate_race_probabilities(
        pred_positions=mu_full,
        driver_dnf_rates=race_df["driver_dnf_rate_10"].to_numpy(dtype=float),
        constructor_dnf_rates=race_df["constructor_dnf_rate_10"].to_numpy(dtype=float),
        base_dnf_rate=base_dnf_rate,
        residual_std=residual_std,
        wet_race=bool(wet_race),
        dnf_risk_multiplier=float(dnf_risk_multiplier),
        driver_pos_gain=race_df["driver_pos_gain_5"].to_numpy(dtype=float),
        seed=seed,
        n_sims=DEFAULT_MONTE_CARLO_SIMS,
    )

    factors_list = compute_driver_factors(
        model=model,
        X_race=X_race,
        mu_full=mu_full,
        feature_medians=feature_medians,
        top_k=4,
    )

    entries: list[dict[str, Any]] = []
    for idx, row in race_df.reset_index(drop=True).iterrows():
        actual_raw = row.get("finish_position")
        actual_pos = int(actual_raw) if pd.notna(actual_raw) else None
        entries.append(
            {
                "driver_id": str(row["driver_id"]),
                "driver_code": str(row["driver_code"]),
                "driver_name": str(row["driver_name"]),
                "constructor_id": str(row["constructor_id"]),
                "constructor_name": str(row["constructor_name"]),
                "grid": int(row["grid"]),
                "predicted_rank": 0,  # filled after sorting
                "expected_position": round(float(expected_pos[idx]), 2),
                "win_prob": round(float(win_prob[idx]), 4),
                "podium_prob": round(float(podium_prob[idx]), 4),
                "points_prob": round(float(points_prob[idx]), 4),
                "actual_position": actual_pos,
                "factors": factors_list[idx],
            }
        )

    entries.sort(
        key=lambda d: (d["expected_position"], -d["win_prob"], d["grid"], d["driver_id"])
    )
    for rank, item in enumerate(entries, start=1):
        item["predicted_rank"] = rank

    meta = race_df.iloc[0]
    return {
        "season": int(season),
        "round": int(round_num),
        "race_name": str(meta["race_name"]),
        "circuit_name": str(meta["circuit_name"]),
        "race_date": str(meta["race_date"]),
        "conditions": {
            "wet_race": bool(wet_race),
            "dnf_risk_multiplier": float(dnf_risk_multiplier),
            "grid_overrides": applied_overrides,
        },
        "predictions": entries,
    }


if __name__ == "__main__":
    summary = train_and_save_model()
    print("Model trained:", summary)

