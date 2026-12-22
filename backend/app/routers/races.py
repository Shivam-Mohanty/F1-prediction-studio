from __future__ import annotations

import json
import math
from functools import lru_cache
from typing import Any

import pandas as pd
from fastapi import APIRouter, HTTPException

from ..config import HISTORY_PARQUET, RACES_JSON
from ..schemas import DriverEntry, RaceDetailResponse, RaceSummary, SeasonsResponse

router = APIRouter(tags=["races"])


def _safe_int(val: Any) -> int | None:
    if val is None:
        return None
    if isinstance(val, float) and math.isnan(val):
        return None
    try:
        if pd.isna(val):
            return None
        return int(val)
    except (TypeError, ValueError):
        return None


def _safe_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        if pd.isna(val):
            return None
        fval = float(val)
        return None if math.isnan(fval) or math.isinf(fval) else fval
    except (TypeError, ValueError):
        return None


@lru_cache(maxsize=2)
def _load_races_json_cached(mtime: float) -> list[dict[str, Any]]:
    with RACES_JSON.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, list):
        return []
    return data


@lru_cache(maxsize=2)
def _load_history_df_cached(mtime: float) -> pd.DataFrame:
    return pd.read_parquet(HISTORY_PARQUET)


def _load_races() -> list[dict[str, Any]]:
    if RACES_JSON.exists():
        return _load_races_json_cached(RACES_JSON.stat().st_mtime)
    if HISTORY_PARQUET.exists():
        df = _load_history_df_cached(HISTORY_PARQUET.stat().st_mtime)
        grouped = (
            df.groupby(
                ["season", "round", "race_name", "circuit_id", "circuit_name", "country", "race_date"],
                as_index=False,
            )
            .agg(
                has_results=("finish_position", lambda s: bool(s.notna().any())),
                has_quali=("quali_position", lambda s: bool(s.notna().any())),
            )
            .sort_values(["season", "round"])
        )
        return grouped.to_dict(orient="records")
    raise HTTPException(status_code=503, detail="Race data is not available yet.")


def _load_history() -> pd.DataFrame:
    if not HISTORY_PARQUET.exists():
        raise HTTPException(status_code=503, detail="Historical race dataset is not available yet.")
    return _load_history_df_cached(HISTORY_PARQUET.stat().st_mtime)


@router.get("/seasons", response_model=SeasonsResponse)
def get_seasons() -> SeasonsResponse:
    races_data = _load_races()
    seasons = sorted({int(r["season"]) for r in races_data}, reverse=True)
    return SeasonsResponse(seasons=seasons)


@router.get("/races/{year}", response_model=list[RaceSummary])
def get_races_by_season(year: int) -> list[RaceSummary]:
    races_data = _load_races()
    season_races = [r for r in races_data if int(r["season"]) == year]
    if not season_races:
        raise HTTPException(status_code=404, detail=f"No races found for season {year}.")
    season_races.sort(key=lambda r: int(r["round"]))
    return [RaceSummary(**r) for r in season_races]


@router.get("/races/{year}/{round_num}", response_model=RaceDetailResponse)
def get_race_detail(year: int, round_num: int) -> RaceDetailResponse:
    df = _load_history()
    race_df = df[(df["season"] == year) & (df["round"] == round_num)]
    if race_df.empty:
        raise HTTPException(
            status_code=404,
            detail=f"Race not found for season {year}, round {round_num}.",
        )

    race_df = race_df.sort_values(by=["finish_position", "grid"], ascending=[True, True], na_position="last")
    first = race_df.iloc[0]

    entries: list[DriverEntry] = []
    for row in race_df.to_dict(orient="records"):
        entries.append(
            DriverEntry(
                driver_id=str(row.get("driver_id", "")),
                driver_code=str(row.get("driver_code", "")),
                driver_name=str(row.get("driver_name", "")),
                constructor_id=str(row.get("constructor_id", "")),
                constructor_name=str(row.get("constructor_name", "")),
                grid=_safe_int(row.get("grid")) or 20,
                quali_position=_safe_int(row.get("quali_position")),
                quali_gap_pct=_safe_float(row.get("quali_gap_pct")),
                finish_position=_safe_int(row.get("finish_position")),
                points=_safe_float(row.get("points")) or 0.0,
                status=str(row.get("status", "")),
                is_dnf=bool(row.get("is_dnf", False)),
            )
        )

    return RaceDetailResponse(
        season=int(first["season"]),
        round=int(first["round"]),
        race_name=str(first["race_name"]),
        circuit_id=str(first["circuit_id"]),
        circuit_name=str(first["circuit_name"]),
        country=str(first["country"]),
        race_date=str(first["race_date"]),
        entries=entries,
    )
