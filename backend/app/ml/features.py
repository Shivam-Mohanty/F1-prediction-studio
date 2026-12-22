"""Leak-free pre-race feature engineering for F1 race prediction."""

from __future__ import annotations

import numpy as np
import pandas as pd

FEATURE_COLS: list[str] = [
    "grid",
    "quali_gap_pct",
    "teammate_quali_delta_pct",
    "driver_form_5",
    "driver_points_5",
    "driver_pos_gain_5",
    "constructor_form_5",
    "constructor_dnf_rate_10",
    "driver_dnf_rate_10",
    "driver_circuit_avg_finish",
    "constructor_circuit_avg_finish",
    "season_driver_points_prior",
    "season_constructor_points_prior",
]

FEATURE_LABELS: dict[str, str] = {
    "grid": "Starting Grid Position",
    "quali_gap_pct": "Qualifying Pace Gap to Pole",
    "teammate_quali_delta_pct": "Qualifying Delta vs Teammate",
    "driver_form_5": "Driver Recent Form (5 Races)",
    "driver_points_5": "Driver Recent Points (5 Races)",
    "driver_pos_gain_5": "Avg Race Positions Gained (5 Races)",
    "constructor_form_5": "Team Recent Form (5 Races)",
    "constructor_dnf_rate_10": "Team Reliability / DNF Rate",
    "driver_dnf_rate_10": "Driver DNF Rate (10 Races)",
    "driver_circuit_avg_finish": "Driver Circuit History",
    "constructor_circuit_avg_finish": "Team Circuit History",
    "season_driver_points_prior": "Season Driver Championship Points",
    "season_constructor_points_prior": "Season Constructor Points",
}


def build_feature_table(df: pd.DataFrame) -> pd.DataFrame:
    """Build strictly leak-free pre-race features for every row.

    Every historical feature for a race at (season, round) uses ONLY data
    from races strictly chronologically before (season, round). Constructor
    features are aggregated to the (season, round, constructor_id) level
    before shifting so two teammates in the same race never leak into one
    another.
    """
    if df.empty:
        out = df.copy()
        for col in FEATURE_COLS:
            if col not in out.columns:
                out[col] = np.nan
        return out

    work = df.copy()
    orig_index = work.index
    work["_orig_idx"] = np.arange(len(work))

    # Ensure numeric types for calculations
    work["season"] = pd.to_numeric(work["season"], errors="coerce").astype(int)
    work["round"] = pd.to_numeric(work["round"], errors="coerce").astype(int)
    work["grid"] = pd.to_numeric(work["grid"], errors="coerce").fillna(20.0)
    work["quali_gap_pct"] = pd.to_numeric(work["quali_gap_pct"], errors="coerce")
    work["finish_position"] = pd.to_numeric(work["finish_position"], errors="coerce")
    work["points"] = pd.to_numeric(work["points"], errors="coerce").fillna(0.0)
    work["_dnf_float"] = work["is_dnf"].fillna(False).astype(bool).astype(float)
    work["_pos_gain"] = work["grid"] - work["finish_position"]

    # Sort chronologically so shift(1) is strictly prior in time
    work = work.sort_values(
        ["season", "round", "driver_id"], kind="mergesort"
    ).reset_index(drop=True)

    # 1. Pre-race teammate qualifying delta (same race, same constructor)
    grp_keys = ["season", "round", "constructor_id"]
    valid_q = work["quali_gap_pct"].notna()
    q_filled = work["quali_gap_pct"].fillna(0.0)
    q_sum = q_filled.groupby([work[k] for k in grp_keys]).transform("sum")
    q_cnt = valid_q.astype(int).groupby([work[k] for k in grp_keys]).transform("sum")
    other_cnt = q_cnt - valid_q.astype(int)
    other_mean = np.where(
        valid_q & (other_cnt > 0),
        (q_sum - q_filled) / np.maximum(other_cnt, 1),
        np.nan,
    )
    work["teammate_quali_delta_pct"] = work["quali_gap_pct"] - other_mean

    # 2. Driver rolling & expanding historical features (strictly shifted by 1 race)
    drv_grp = work.groupby("driver_id", sort=False)
    work["driver_form_5"] = drv_grp["finish_position"].transform(
        lambda s: s.shift(1).rolling(5, min_periods=1).mean()
    )
    work["driver_points_5"] = drv_grp["points"].transform(
        lambda s: s.shift(1).rolling(5, min_periods=1).mean()
    )
    work["driver_pos_gain_5"] = drv_grp["_pos_gain"].transform(
        lambda s: s.shift(1).rolling(5, min_periods=1).mean()
    )
    work["driver_dnf_rate_10"] = drv_grp["_dnf_float"].transform(
        lambda s: s.shift(1).rolling(10, min_periods=1).mean()
    )

    # Driver circuit history (prior races at same circuit_id)
    work["driver_circuit_avg_finish"] = work.groupby(
        ["driver_id", "circuit_id"], sort=False
    )["finish_position"].transform(
        lambda s: s.shift(1).expanding(min_periods=1).mean()
    )

    # Driver cumulative season points prior to this round
    work["season_driver_points_prior"] = work.groupby(
        ["season", "driver_id"], sort=False
    )["points"].transform(lambda s: s.cumsum().shift(1).fillna(0.0))

    # 3. Constructor race-level aggregates (prevents same-race teammate leakage)
    ctor_race = (
        work.groupby(["season", "round", "constructor_id"], as_index=False)
        .agg(
            _ctor_finish=("finish_position", "mean"),
            _ctor_dnf=("_dnf_float", "mean"),
            _ctor_points=("points", "sum"),
        )
        .sort_values(["constructor_id", "season", "round"], kind="mergesort")
        .reset_index(drop=True)
    )
    ctor_grp = ctor_race.groupby("constructor_id", sort=False)
    ctor_race["constructor_form_5"] = ctor_grp["_ctor_finish"].transform(
        lambda s: s.shift(1).rolling(5, min_periods=1).mean()
    )
    ctor_race["constructor_dnf_rate_10"] = ctor_grp["_ctor_dnf"].transform(
        lambda s: s.shift(1).rolling(10, min_periods=1).mean()
    )
    ctor_race["season_constructor_points_prior"] = ctor_race.groupby(
        ["season", "constructor_id"], sort=False
    )["_ctor_points"].transform(lambda s: s.cumsum().shift(1).fillna(0.0))

    work = work.merge(
        ctor_race[
            [
                "season",
                "round",
                "constructor_id",
                "constructor_form_5",
                "constructor_dnf_rate_10",
                "season_constructor_points_prior",
            ]
        ],
        on=["season", "round", "constructor_id"],
        how="left",
    )

    # Constructor circuit history (race-level aggregation before expanding shift)
    ctor_circ = (
        work.groupby(
            ["season", "round", "constructor_id", "circuit_id"], as_index=False
        )
        .agg(_ctor_circ_finish=("finish_position", "mean"))
        .sort_values(
            ["constructor_id", "circuit_id", "season", "round"], kind="mergesort"
        )
        .reset_index(drop=True)
    )
    ctor_circ["constructor_circuit_avg_finish"] = ctor_circ.groupby(
        ["constructor_id", "circuit_id"], sort=False
    )["_ctor_circ_finish"].transform(
        lambda s: s.shift(1).expanding(min_periods=1).mean()
    )

    work = work.merge(
        ctor_circ[
            [
                "season",
                "round",
                "constructor_id",
                "circuit_id",
                "constructor_circuit_avg_finish",
            ]
        ],
        on=["season", "round", "constructor_id", "circuit_id"],
        how="left",
    )

    # Restore original row ordering and clean up helper columns
    work = work.sort_values("_orig_idx", kind="mergesort").drop(
        columns=["_orig_idx", "_dnf_float", "_pos_gain"]
    )
    work.index = orig_index
    return work

