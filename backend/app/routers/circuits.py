from __future__ import annotations

import math
from functools import lru_cache
from typing import Any

import pandas as pd
from fastapi import APIRouter, HTTPException

from ..config import HISTORY_PARQUET
from ..data.circuits_catalog import get_circuit_metadata
from ..schemas import (
    CircuitBiggestCharge,
    CircuitConstructorStat,
    CircuitDetailResponse,
    CircuitDriverStat,
    CircuitLapRecord,
    CircuitListResponse,
    CircuitQualiLap,
    CircuitRecentWinner,
    CircuitSummary,
    CircuitTopWinner,
)

router = APIRouter(tags=["circuits"])


def _format_ms(ms: float) -> str:
    total_s = ms / 1000.0
    minutes = int(total_s // 60)
    seconds = total_s - minutes * 60
    return f"{minutes}:{seconds:06.3f}"


def _clean_str(val: Any, default: str = "") -> str:
    if val is None:
        return default
    try:
        if pd.isna(val):
            return default
    except (TypeError, ValueError):
        pass
    s = str(val).strip()
    return default if not s or s.lower() == "nan" else s


@lru_cache(maxsize=2)
def _build_all_circuit_analytics(mtime: float) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    df = pd.read_parquet(HISTORY_PARQUET)
    summaries: list[dict[str, Any]] = []
    details: dict[str, dict[str, Any]] = {}

    for circuit_id_raw, cdf in df.groupby("circuit_id", sort=True):
        circuit_id = str(circuit_id_raw)
        meta = get_circuit_metadata(circuit_id)

        # Latest race info for this circuit
        cdf_sorted = cdf.sort_values(["season", "round"], ascending=[False, False])
        latest_row = cdf_sorted.iloc[0]
        circuit_name = _clean_str(latest_row.get("circuit_name"), circuit_id)
        country = _clean_str(latest_row.get("country"), "")
        latest_season = int(latest_row["season"])
        latest_round = int(latest_row["round"])
        latest_race_name = _clean_str(latest_row.get("race_name"), "")

        race_keys = cdf[["season", "round"]].drop_duplicates()
        races_count = int(len(race_keys))

        # Winners (finish_position == 1)
        winners_df = cdf[cdf["finish_position"] == 1].copy()
        winners_count = len(winners_df)

        # Pole-to-win % (winner started P1 on grid)
        if winners_count > 0:
            pole_wins = int((winners_df["grid"] == 1).sum())
            pole_to_win_pct = round(pole_wins / winners_count * 100.0, 1)
            avg_winner_grid = round(float(winners_df["grid"].mean()), 2)
        else:
            pole_to_win_pct = 0.0
            avg_winner_grid = 0.0

        # Average DNF rate (%)
        avg_dnf_rate = round(float(cdf["is_dnf"].fillna(False).astype(bool).mean() * 100.0), 1)

        # Driver stats (wins, podiums, avg_finish)
        drv_stats: list[dict[str, Any]] = []
        for drv_id_raw, g in cdf.groupby("driver_id", sort=False):
            g_latest = g.sort_values(["season", "round"], ascending=[False, False]).iloc[0]
            wins = int((g["finish_position"] == 1).sum())
            podiums = int((g["finish_position"] <= 3).sum())
            fin = g["finish_position"].dropna()
            avg_fin = round(float(fin.mean()), 2) if len(fin) > 0 else 20.0
            drv_stats.append(
                {
                    "driver_id": str(drv_id_raw),
                    "driver_code": _clean_str(g_latest.get("driver_code"), str(drv_id_raw)[:3].upper()),
                    "driver_name": _clean_str(g_latest.get("driver_name"), str(drv_id_raw)),
                    "constructor_id": _clean_str(g_latest.get("constructor_id"), ""),
                    "wins": wins,
                    "podiums": podiums,
                    "avg_finish": avg_fin,
                }
            )
        drv_stats.sort(key=lambda d: (-d["wins"], -d["podiums"], d["avg_finish"], d["driver_code"]))
        top_drivers = drv_stats[:5]

        top_winner: dict[str, Any] | None = None
        if top_drivers and top_drivers[0]["wins"] > 0:
            tw = top_drivers[0]
            top_winner = {
                "driver_id": tw["driver_id"],
                "driver_code": tw["driver_code"],
                "driver_name": tw["driver_name"],
                "constructor_id": tw["constructor_id"],
                "wins": tw["wins"],
            }

        # Constructor stats
        ctor_stats: list[dict[str, Any]] = []
        for ctor_id_raw, g in cdf.groupby("constructor_id", sort=False):
            g_latest = g.sort_values(["season", "round"], ascending=[False, False]).iloc[0]
            wins = int((g["finish_position"] == 1).sum())
            podiums = int((g["finish_position"] <= 3).sum())
            ctor_stats.append(
                {
                    "constructor_id": str(ctor_id_raw),
                    "constructor_name": _clean_str(g_latest.get("constructor_name"), str(ctor_id_raw)),
                    "wins": wins,
                    "podiums": podiums,
                }
            )
        ctor_stats.sort(key=lambda c: (-c["wins"], -c["podiums"], c["constructor_name"]))
        top_constructors = ctor_stats[:5]

        # Biggest charge (classified non-DNF driver with max grid - finish_position)
        classified = cdf[(~cdf["is_dnf"].fillna(False).astype(bool)) & cdf["finish_position"].notna()].copy()
        biggest_charge: dict[str, Any] | None = None
        if not classified.empty:
            classified["pos_gain"] = classified["grid"].astype(int) - classified["finish_position"].astype(int)
            best_row = classified.sort_values(
                ["pos_gain", "finish_position", "season"], ascending=[False, True, False]
            ).iloc[0]
            gain = int(best_row["pos_gain"])
            if gain > 0:
                biggest_charge = {
                    "season": int(best_row["season"]),
                    "driver_code": _clean_str(best_row.get("driver_code"), ""),
                    "driver_name": _clean_str(best_row.get("driver_name"), ""),
                    "constructor_id": _clean_str(best_row.get("constructor_id"), ""),
                    "grid": int(best_row["grid"]),
                    "finish_position": int(best_row["finish_position"]),
                    "positions_gained": gain,
                }

        # Top 5 fastest qualifying laps
        qdf = cdf[cdf["quali_best_ms"].notna()].copy()
        qdf = qdf[qdf["quali_best_ms"] > 0]
        fastest_quali_laps: list[dict[str, Any]] = []
        if not qdf.empty:
            for _, row in qdf.sort_values("quali_best_ms", ascending=True).head(5).iterrows():
                ms = float(row["quali_best_ms"])
                if math.isnan(ms) or math.isinf(ms):
                    continue
                fastest_quali_laps.append(
                    {
                        "season": int(row["season"]),
                        "driver_code": _clean_str(row.get("driver_code"), ""),
                        "driver_name": _clean_str(row.get("driver_name"), ""),
                        "constructor_id": _clean_str(row.get("constructor_id"), ""),
                        "lap_time_ms": round(ms, 1),
                        "lap_time_str": _format_ms(ms),
                    }
                )

        # Recent winners descending by season/round with pole_sitter_code
        pole_by_race: dict[tuple[int, int], str] = {}
        for (s_val, r_val), rg in cdf.groupby(["season", "round"], sort=False):
            q1 = rg[rg["quali_position"] == 1]
            if not q1.empty:
                pole_by_race[(int(s_val), int(r_val))] = _clean_str(q1.iloc[0].get("driver_code"), "")
            else:
                g1 = rg[rg["grid"] == 1]
                if not g1.empty:
                    pole_by_race[(int(s_val), int(r_val))] = _clean_str(g1.iloc[0].get("driver_code"), "")

        recent_winners: list[dict[str, Any]] = []
        for _, wrow in winners_df.sort_values(["season", "round"], ascending=[False, False]).iterrows():
            s_i = int(wrow["season"])
            r_i = int(wrow["round"])
            recent_winners.append(
                {
                    "season": s_i,
                    "round": r_i,
                    "race_name": _clean_str(wrow.get("race_name"), ""),
                    "race_date": _clean_str(wrow.get("race_date"), ""),
                    "winner_code": _clean_str(wrow.get("driver_code"), ""),
                    "winner_name": _clean_str(wrow.get("driver_name"), ""),
                    "constructor_id": _clean_str(wrow.get("constructor_id"), ""),
                    "constructor_name": _clean_str(wrow.get("constructor_name"), ""),
                    "grid": int(wrow["grid"]),
                    "pole_sitter_code": pole_by_race.get((s_i, r_i)) or None,
                }
            )

        # Combine curated circuit facts + data-derived stat fact
        facts = list(meta["facts"])
        if races_count >= 2:
            facts.append(
                f"Across {races_count} Grands Prix in our 2018–2026 dataset, the pole-sitter won {pole_to_win_pct:.1f}% of races with an average DNF attrition of {avg_dnf_rate:.1f}%."
            )
        elif biggest_charge is not None:
            facts.append(
                f"Biggest comeback in our dataset: {biggest_charge['driver_name']} charged from P{biggest_charge['grid']} to P{biggest_charge['finish_position']} (+{biggest_charge['positions_gained']} places) in {biggest_charge['season']}."
            )

        summary_item = {
            "circuit_id": circuit_id,
            "circuit_name": circuit_name,
            "country": country,
            "locality": meta["locality"],
            "lat": float(meta["lat"]),
            "lng": float(meta["lng"]),
            "track_type": meta["track_type"],
            "length_km": float(meta["length_km"]),
            "corners": int(meta["corners"]),
            "races_count": races_count,
            "latest_season": latest_season,
            "latest_round": latest_round,
            "latest_race_name": latest_race_name,
            "top_winner": top_winner,
            "pole_to_win_pct": pole_to_win_pct,
            "avg_dnf_rate": avg_dnf_rate,
        }
        summaries.append(summary_item)

        details[circuit_id] = {
            "circuit_id": circuit_id,
            "circuit_name": circuit_name,
            "country": country,
            "locality": meta["locality"],
            "lat": float(meta["lat"]),
            "lng": float(meta["lng"]),
            "track_type": meta["track_type"],
            "length_km": float(meta["length_km"]),
            "corners": int(meta["corners"]),
            "first_gp": int(meta["first_gp"]),
            "lap_record": meta["lap_record"],
            "latest_season": latest_season,
            "latest_round": latest_round,
            "latest_race_name": latest_race_name,
            "races_count": races_count,
            "pole_to_win_pct": pole_to_win_pct,
            "avg_dnf_rate": avg_dnf_rate,
            "avg_winner_grid": avg_winner_grid,
            "biggest_charge": biggest_charge,
            "top_drivers": top_drivers,
            "top_constructors": top_constructors,
            "fastest_quali_laps": fastest_quali_laps,
            "recent_winners": recent_winners,
            "facts": facts,
        }

    summaries.sort(key=lambda c: (-c["latest_season"], -c["races_count"], c["circuit_name"]))
    return summaries, details


def _load_circuits_data() -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    if not HISTORY_PARQUET.exists():
        raise HTTPException(status_code=503, detail="Historical race dataset is not available yet.")
    return _build_all_circuit_analytics(HISTORY_PARQUET.stat().st_mtime)


@router.get("/circuits", response_model=CircuitListResponse)
def list_circuits() -> CircuitListResponse:
    summaries, _ = _load_circuits_data()
    return CircuitListResponse(
        circuits=[
            CircuitSummary(
                **{
                    **item,
                    "top_winner": CircuitTopWinner(**item["top_winner"]) if item["top_winner"] else None,
                }
            )
            for item in summaries
        ]
    )


@router.get("/circuits/{circuit_id}", response_model=CircuitDetailResponse)
def get_circuit_detail(circuit_id: str) -> CircuitDetailResponse:
    _, details = _load_circuits_data()
    norm_id = circuit_id.strip().lower()
    item = details.get(norm_id)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Circuit '{circuit_id}' not found.")

    return CircuitDetailResponse(
        **{
            **item,
            "lap_record": CircuitLapRecord(**item["lap_record"]),
            "biggest_charge": (
                CircuitBiggestCharge(**item["biggest_charge"]) if item["biggest_charge"] else None
            ),
            "top_drivers": [CircuitDriverStat(**d) for d in item["top_drivers"]],
            "top_constructors": [CircuitConstructorStat(**c) for c in item["top_constructors"]],
            "fastest_quali_laps": [CircuitQualiLap(**q) for q in item["fastest_quali_laps"]],
            "recent_winners": [CircuitRecentWinner(**w) for w in item["recent_winners"]],
        }
    )
