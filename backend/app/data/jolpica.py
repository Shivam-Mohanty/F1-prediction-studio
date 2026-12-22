"""Jolpica-F1 (Ergast-compatible) historical data client and dataset builder."""

from __future__ import annotations

import json
import logging
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import pandas as pd

from app.config import (
    CACHE_DIR,
    END_SEASON,
    HISTORY_PARQUET,
    JOLPICA_BASE_URL,
    RACES_JSON,
    START_SEASON,
)

logger = logging.getLogger(__name__)

_LAP_STATUS_RE = re.compile(r"^\+\d+\s+Laps?$", re.IGNORECASE)
_TIME_RE = re.compile(r"^(?:(\d+):)?(\d+(?:\.\d+)?)$")

HISTORY_COLUMNS = [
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
    "quali_best_ms",
    "pole_time_ms",
    "quali_gap_pct",
    "finish_position",
    "points",
    "status",
    "is_dnf",
]


def parse_lap_time_ms(time_str: str | None) -> float:
    """Convert an Ergast/Jolpica lap time string (e.g. '1:23.456' or '59.123') to milliseconds."""
    if not time_str or not isinstance(time_str, str):
        return np.nan
    cleaned = time_str.strip()
    if not cleaned:
        return np.nan
    match = _TIME_RE.match(cleaned)
    if not match:
        return np.nan
    minutes_str, seconds_str = match.groups()
    minutes = int(minutes_str) if minutes_str else 0
    seconds = float(seconds_str)
    return (minutes * 60.0 + seconds) * 1000.0


def is_status_dnf(status: str | None) -> bool:
    """Return False if status is 'Finished', 'Lapped', or matches '+N Lap(s)', else True."""
    if not status or not isinstance(status, str):
        return True
    cleaned = status.strip()
    if cleaned in {"Finished", "Lapped"}:
        return False
    if _LAP_STATUS_RE.match(cleaned):
        return False
    return True


def _extract_driver_code(driver: dict[str, Any]) -> str:
    code = (driver.get("code") or "").strip()
    if code:
        return code.upper()
    family = (driver.get("familyName") or driver.get("driverId") or "UNK").strip()
    return family[:3].upper()


def _extract_driver_name(driver: dict[str, Any]) -> str:
    given = (driver.get("givenName") or "").strip()
    family = (driver.get("familyName") or "").strip()
    full = f"{given} {family}".strip()
    return full or str(driver.get("driverId") or "Unknown")


class JolpicaClient:
    """Polite, retrying HTTP client for the Jolpica-F1 Ergast-compatible API."""

    def __init__(
        self,
        base_url: str = JOLPICA_BASE_URL,
        min_interval: float = 0.35,
        timeout: float = 30.0,
        max_retries: int = 6,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.min_interval = min_interval
        self.max_retries = max_retries
        self._last_request_ts = 0.0
        self._client = httpx.Client(
            timeout=timeout,
            headers={"User-Agent": "F1-Race-Winner-Predictor/1.0"},
            follow_redirects=True,
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "JolpicaClient":
        return self

    def __exit__(self, *args: Any) -> None:
        self.close()

    def _pace(self) -> None:
        now = time.monotonic()
        elapsed = now - self._last_request_ts
        if elapsed < self.min_interval:
            time.sleep(self.min_interval - elapsed)
        self._last_request_ts = time.monotonic()

    def get_json(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        url = f"{self.base_url}/{path.lstrip('/')}"
        for attempt in range(self.max_retries):
            self._pace()
            try:
                resp = self._client.get(url, params=params)
                if resp.status_code == 429:
                    retry_after = resp.headers.get("Retry-After")
                    wait = float(retry_after) if retry_after and retry_after.isdigit() else (2.0 * (2**attempt))
                    wait = min(wait, 60.0)
                    logger.warning("429 rate-limited on %s; sleeping %.1fs (attempt %d)", url, wait, attempt + 1)
                    time.sleep(wait)
                    continue
                if resp.status_code >= 500:
                    wait = min(2.0 * (2**attempt), 30.0)
                    logger.warning("HTTP %d on %s; sleeping %.1fs (attempt %d)", resp.status_code, url, wait, attempt + 1)
                    time.sleep(wait)
                    continue
                if resp.status_code == 404:
                    return {}
                resp.raise_for_status()
                return resp.json()
            except (httpx.RequestError, httpx.HTTPStatusError) as exc:
                if attempt == self.max_retries - 1:
                    raise
                wait = min(2.0 * (2**attempt), 30.0)
                logger.warning("Request error on %s (%s); sleeping %.1fs", url, exc, wait)
                time.sleep(wait)
        return {}

    def _fetch_paginated_races(
        self,
        path: str,
        merge_list_key: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Fetch all pages of a RaceTable endpoint, merging split races across pages."""
        offset = 0
        merged: dict[tuple[int, int], dict[str, Any]] = {}
        order: list[tuple[int, int]] = []

        while True:
            payload = self.get_json(path, params={"limit": limit, "offset": offset})
            mrdata = payload.get("MRData")
            if not mrdata:
                break

            total = int(mrdata.get("total", 0))
            races = mrdata.get("RaceTable", {}).get("Races", [])
            if not races:
                break

            for race in races:
                key = (int(race["season"]), int(race["round"]))
                if key not in merged:
                    merged[key] = dict(race)
                    if merge_list_key:
                        merged[key][merge_list_key] = list(race.get(merge_list_key, []))
                    order.append(key)
                elif merge_list_key:
                    merged[key][merge_list_key].extend(race.get(merge_list_key, []))

            offset += limit
            if offset >= total:
                break

        return [merged[k] for k in order]

    def fetch_season_schedule(self, season: int) -> list[dict[str, Any]]:
        return self._fetch_paginated_races(f"{season}.json", merge_list_key=None)

    def fetch_season_results(self, season: int) -> list[dict[str, Any]]:
        return self._fetch_paginated_races(f"{season}/results.json", merge_list_key="Results")

    def fetch_season_qualifying(self, season: int) -> list[dict[str, Any]]:
        return self._fetch_paginated_races(f"{season}/qualifying.json", merge_list_key="QualifyingResults")

    def fetch_race_qualifying(self, season: int, round_num: int) -> list[dict[str, Any]]:
        races = self._fetch_paginated_races(
            f"{season}/{round_num}/qualifying.json",
            merge_list_key="QualifyingResults",
        )
        return races[0].get("QualifyingResults", []) if races else []


def _parse_quali_best_ms(q_entry: dict[str, Any]) -> float:
    times = [
        parse_lap_time_ms(q_entry.get("Q1")),
        parse_lap_time_ms(q_entry.get("Q2")),
        parse_lap_time_ms(q_entry.get("Q3")),
    ]
    valid = [t for t in times if not np.isnan(t)]
    return float(min(valid)) if valid else np.nan


def _parse_grid(raw_grid: Any) -> int:
    try:
        val = int(raw_grid)
        return 20 if val <= 0 else val
    except (TypeError, ValueError):
        return 20


def build_datasets(
    start_season: int = START_SEASON,
    end_season: int | None = None,
    client: JolpicaClient | None = None,
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Fetch 2018..end_season race results and qualifying from Jolpica-F1 and build tables."""
    if end_season is None:
        current_year = datetime.now(timezone.utc).year
        end_season = min(max(current_year, END_SEASON), END_SEASON)

    own_client = client is None
    if own_client:
        client = JolpicaClient()

    history_rows: list[dict[str, Any]] = []
    races_meta: dict[tuple[int, int], dict[str, Any]] = {}

    try:
        for season in range(start_season, end_season + 1):
            logger.info("Fetching season %d schedule, results, and qualifying...", season)
            schedule = client.fetch_season_schedule(season)
            results_races = client.fetch_season_results(season)
            quali_races = client.fetch_season_qualifying(season)

            if not schedule and not results_races and not quali_races:
                logger.info("Season %d has no data available yet; skipping.", season)
                continue

            # Index schedule metadata
            for race in schedule:
                key = (int(race["season"]), int(race["round"]))
                circuit = race.get("Circuit", {})
                location = circuit.get("Location", {})
                races_meta[key] = {
                    "season": key[0],
                    "round": key[1],
                    "race_name": str(race.get("raceName", "")),
                    "circuit_id": str(circuit.get("circuitId", "")),
                    "circuit_name": str(circuit.get("circuitName", "")),
                    "country": str(location.get("country", "")),
                    "race_date": str(race.get("date", "")),
                    "has_results": False,
                    "has_quali": False,
                }

            # Index qualifying by (season, round) -> driver_id -> (quali_position, quali_best_ms)
            quali_by_race: dict[tuple[int, int], dict[str, tuple[float, float]]] = {}
            pole_by_race: dict[tuple[int, int], float] = {}

            for race in quali_races:
                key = (int(race["season"]), int(race["round"]))
                q_entries = race.get("QualifyingResults", [])
                if key not in races_meta:
                    circuit = race.get("Circuit", {})
                    location = circuit.get("Location", {})
                    races_meta[key] = {
                        "season": key[0],
                        "round": key[1],
                        "race_name": str(race.get("raceName", "")),
                        "circuit_id": str(circuit.get("circuitId", "")),
                        "circuit_name": str(circuit.get("circuitName", "")),
                        "country": str(location.get("country", "")),
                        "race_date": str(race.get("date", "")),
                        "has_results": False,
                        "has_quali": False,
                    }
                if q_entries:
                    races_meta[key]["has_quali"] = True

                driver_quali: dict[str, tuple[float, float]] = {}
                valid_times: list[float] = []
                for q in q_entries:
                    driver_id = str(q.get("Driver", {}).get("driverId", ""))
                    if not driver_id:
                        continue
                    try:
                        q_pos = float(int(q["position"]))
                    except (KeyError, TypeError, ValueError):
                        q_pos = np.nan
                    q_best = _parse_quali_best_ms(q)
                    driver_quali[driver_id] = (q_pos, q_best)
                    if not np.isnan(q_best):
                        valid_times.append(q_best)

                quali_by_race[key] = driver_quali
                pole_by_race[key] = float(min(valid_times)) if valid_times else np.nan

            # Build race result rows
            for race in results_races:
                key = (int(race["season"]), int(race["round"]))
                circuit = race.get("Circuit", {})
                location = circuit.get("Location", {})
                race_name = str(race.get("raceName", ""))
                circuit_id = str(circuit.get("circuitId", ""))
                circuit_name = str(circuit.get("circuitName", ""))
                country = str(location.get("country", ""))
                race_date = str(race.get("date", ""))

                if key not in races_meta:
                    races_meta[key] = {
                        "season": key[0],
                        "round": key[1],
                        "race_name": race_name,
                        "circuit_id": circuit_id,
                        "circuit_name": circuit_name,
                        "country": country,
                        "race_date": race_date,
                        "has_results": False,
                        "has_quali": False,
                    }

                results = race.get("Results", [])
                if results:
                    races_meta[key]["has_results"] = True

                race_quali = quali_by_race.get(key, {})
                pole_ms = pole_by_race.get(key, np.nan)

                seen_drivers: set[str] = set()
                for res in results:
                    driver = res.get("Driver", {})
                    constructor = res.get("Constructor", {})
                    driver_id = str(driver.get("driverId", ""))
                    if not driver_id or driver_id in seen_drivers:
                        continue
                    seen_drivers.add(driver_id)

                    q_pos, q_best = race_quali.get(driver_id, (np.nan, np.nan))
                    if not np.isnan(q_best) and not np.isnan(pole_ms) and pole_ms > 0:
                        q_gap_pct = (q_best - pole_ms) / pole_ms * 100.0
                    else:
                        q_gap_pct = np.nan

                    status = str(res.get("status", ""))
                    try:
                        finish_pos = int(res["position"])
                    except (KeyError, TypeError, ValueError):
                        finish_pos = 20
                    try:
                        points = float(res.get("points", 0.0))
                    except (TypeError, ValueError):
                        points = 0.0

                    history_rows.append(
                        {
                            "season": key[0],
                            "round": key[1],
                            "race_name": race_name,
                            "circuit_id": circuit_id,
                            "circuit_name": circuit_name,
                            "country": country,
                            "race_date": race_date,
                            "driver_id": driver_id,
                            "driver_code": _extract_driver_code(driver),
                            "driver_name": _extract_driver_name(driver),
                            "constructor_id": str(constructor.get("constructorId", "")),
                            "constructor_name": str(constructor.get("name", "")),
                            "grid": _parse_grid(res.get("grid")),
                            "quali_position": q_pos,
                            "quali_best_ms": q_best,
                            "pole_time_ms": pole_ms,
                            "quali_gap_pct": q_gap_pct,
                            "finish_position": finish_pos,
                            "points": points,
                            "status": status,
                            "is_dnf": is_status_dnf(status),
                        }
                    )
    finally:
        if own_client:
            client.close()

    df = pd.DataFrame(history_rows, columns=HISTORY_COLUMNS)
    if not df.empty:
        df = df.sort_values(["season", "round", "finish_position", "driver_id"]).reset_index(drop=True)
        df["season"] = df["season"].astype("int64")
        df["round"] = df["round"].astype("int64")
        df["grid"] = df["grid"].astype("int64")
        df["quali_position"] = df["quali_position"].astype("float64")
        df["quali_best_ms"] = df["quali_best_ms"].astype("float64")
        df["pole_time_ms"] = df["pole_time_ms"].astype("float64")
        df["quali_gap_pct"] = df["quali_gap_pct"].astype("float64")
        df["finish_position"] = df["finish_position"].astype("int64")
        df["points"] = df["points"].astype("float64")
        df["is_dnf"] = df["is_dnf"].astype("bool")

    races_list = [races_meta[k] for k in sorted(races_meta.keys())]
    return df, races_list


def save_datasets(
    df: pd.DataFrame,
    races_list: list[dict[str, Any]],
    parquet_path: Path = HISTORY_PARQUET,
    races_path: Path = RACES_JSON,
) -> None:
    """Persist the historical DataFrame to Parquet and race metadata to JSON."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    parquet_path.parent.mkdir(parents=True, exist_ok=True)
    races_path.parent.mkdir(parents=True, exist_ok=True)

    df.to_parquet(parquet_path, index=False, engine="pyarrow")
    with races_path.open("w", encoding="utf-8") as fh:
        json.dump(races_list, fh, indent=2, ensure_ascii=False)


def ingest_all(
    start_season: int = START_SEASON,
    end_season: int = END_SEASON,
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Fetch all F1 data from Jolpica-F1 and save cache files."""
    df, races_list = build_datasets(start_season=start_season, end_season=end_season)
    save_datasets(df, races_list)
    return df, races_list

