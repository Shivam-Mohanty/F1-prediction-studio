"""Telemetry and pace client backed by OpenF1 (public, cached) with optional FastF1 auth mode."""

from __future__ import annotations

import json
import logging
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

import fastf1
import httpx
import numpy as np
import pandas as pd

from ..config import CACHE_DIR, RACES_JSON

logger = logging.getLogger(__name__)

FASTF1_CACHE_DIR = CACHE_DIR / "fastf1"
FASTF1_CACHE_DIR.mkdir(parents=True, exist_ok=True)
OPENF1_CACHE_DIR = CACHE_DIR / "openf1"
OPENF1_CACHE_DIR.mkdir(parents=True, exist_ok=True)

try:
    if hasattr(fastf1.Cache, "configure"):
        fastf1.Cache.configure(cache_dir=str(FASTF1_CACHE_DIR))
    else:
        fastf1.Cache.enable_cache(str(FASTF1_CACHE_DIR))
except Exception:
    pass

logging.getLogger("fastf1").setLevel(logging.WARNING)

OPENF1_BASE_URL = "https://api.openf1.org/v1"
VALID_SESSIONS = {"FP1", "FP2", "FP3", "Q", "SQ", "S", "SS", "R"}
SESSION_NAME_MAP: dict[str, tuple[str, ...]] = {
    "FP1": ("Practice 1",),
    "FP2": ("Practice 2",),
    "FP3": ("Practice 3",),
    "Q": ("Qualifying",),
    "SQ": ("Sprint Qualifying", "Sprint Shootout"),
    "SS": ("Sprint Shootout", "Sprint Qualifying"),
    "S": ("Sprint",),
    "R": ("Race",),
}
DEFAULT_TEAM_COLOR = "#94A3B8"
INTERP_POINTS = 300

# In-memory caches on top of disk caches
_SESSION_CACHE: dict[tuple[int, int, str], tuple[Any, bool]] = {}
_RESULT_CACHE: dict[tuple[Any, ...], dict[str, Any]] = {}
_MAX_SESSION_CACHE = 6
_MAX_RESULT_CACHE = 64


def _use_fastf1_primary() -> bool:
    return bool(os.environ.get("F1_USERNAME") and os.environ.get("F1_PASSWORD"))


def _normalize_session(session_type: str) -> str:
    norm = str(session_type or "").strip().upper()
    if norm not in VALID_SESSIONS:
        raise ValueError(
            f"Unsupported session type '{session_type}'. Expected one of {sorted(VALID_SESSIONS)}."
        )
    return norm


def _normalize_color(raw: Any) -> str:
    if raw is None:
        return DEFAULT_TEAM_COLOR
    try:
        if pd.isna(raw):
            return DEFAULT_TEAM_COLOR
    except (TypeError, ValueError):
        pass
    color = str(raw).strip()
    if not color or color.lower() == "nan":
        return DEFAULT_TEAM_COLOR
    if not color.startswith("#"):
        color = f"#{color}"
    if len(color) not in (4, 7):
        return DEFAULT_TEAM_COLOR
    return color.upper()


def _format_lap_time(ms: float | None) -> str | None:
    if ms is None or math.isnan(ms) or ms <= 0:
        return None
    total_seconds = ms / 1000.0
    minutes = int(total_seconds // 60)
    seconds = total_seconds - minutes * 60
    return f"{minutes}:{seconds:06.3f}"


def _td_to_ms(td: Any) -> float | None:
    if td is None or pd.isna(td):
        return None
    try:
        return float(pd.Timedelta(td).total_seconds() * 1000.0)
    except Exception:
        return None


def _cache_put(key: tuple[Any, ...], value: dict[str, Any]) -> dict[str, Any]:
    if len(_RESULT_CACHE) >= _MAX_RESULT_CACHE and key not in _RESULT_CACHE:
        _RESULT_CACHE.pop(next(iter(_RESULT_CACHE)), None)
    _RESULT_CACHE[key] = value
    return value


def _parse_iso(ts: str) -> datetime:
    cleaned = ts.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


# ---------------------------------------------------------------------------
# OpenF1 client with local JSON disk caching
# ---------------------------------------------------------------------------


def _openf1_get(endpoint: str, params: dict[str, Any], cache_file: Path) -> list[dict[str, Any]]:
    if cache_file.exists():
        with cache_file.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, list):
            return data

    base = f"{OPENF1_BASE_URL}/{endpoint.lstrip('/')}"
    query_parts: list[str] = []
    for key, val in params.items():
        if key.endswith((">=", "<=", ">", "<")):
            query_parts.append(f"{key}{quote(str(val), safe=':-T.Z')}")
        else:
            query_parts.append(f"{quote(str(key), safe='')}={quote(str(val), safe=':-T.Z')}")
    url = f"{base}?{'&'.join(query_parts)}" if query_parts else base

    last_err: Exception | None = None
    for attempt in range(4):
        try:
            with httpx.Client(timeout=30.0) as client:
                resp = client.get(url)
            if resp.status_code == 429:
                time.sleep(1.5 * (attempt + 1))
                continue
            if resp.status_code >= 500:
                time.sleep(1.0 * (attempt + 1))
                continue
            if resp.status_code == 404:
                return []
            resp.raise_for_status()
            payload = resp.json()
            if not isinstance(payload, list):
                return []
            if payload:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                with cache_file.open("w", encoding="utf-8") as fh:
                    json.dump(payload, fh)
            return payload
        except Exception as exc:
            last_err = exc
            time.sleep(1.0 * (attempt + 1))

    raise KeyError(f"OpenF1 request failed for {endpoint}: {last_err}")


def _lookup_race_meta(year: int, round_num: int) -> dict[str, Any] | None:
    if not RACES_JSON.exists():
        return None
    try:
        with RACES_JSON.open("r", encoding="utf-8") as fh:
            races = json.load(fh)
        for item in races:
            if int(item.get("season", -1)) == year and int(item.get("round", -1)) == round_num:
                return item
    except Exception:
        return None
    return None


def _openf1_resolve_session(year: int, round_num: int, sess_norm: str) -> tuple[dict[str, Any], str]:
    if year < 2023 or round_num < 1:
        raise KeyError(f"OpenF1 telemetry is available from 2023 onwards (requested {year} R{round_num}).")

    sessions = _openf1_get(
        "sessions",
        {"year": year},
        OPENF1_CACHE_DIR / f"sessions_{year}.json",
    )
    if not sessions:
        raise KeyError(f"No OpenF1 sessions found for season {year}.")

    race_meta = _lookup_race_meta(year, round_num)
    race_sessions = [
        s for s in sessions
        if str(s.get("session_name", "")).strip() == "Race" and s.get("date_start")
    ]
    race_sessions.sort(key=lambda s: str(s["date_start"]))

    meeting_key: int | None = None
    race_name = (
        str(race_meta["race_name"])
        if race_meta and race_meta.get("race_name")
        else f"{year} Round {round_num}"
    )

    if race_meta and race_meta.get("race_date"):
        target_date = datetime.strptime(str(race_meta["race_date"]), "%Y-%m-%d").date()
        best_match: tuple[int, dict[str, Any]] | None = None
        for rs in race_sessions:
            try:
                s_date = _parse_iso(str(rs["date_start"])).date()
                diff = abs((s_date - target_date).days)
                if diff <= 3 and (best_match is None or diff < best_match[0]):
                    best_match = (diff, rs)
            except Exception:
                continue
        if best_match is not None:
            meeting_key = int(best_match[1]["meeting_key"])

    if meeting_key is None:
        if 1 <= round_num <= len(race_sessions):
            matched_race = race_sessions[round_num - 1]
            meeting_key = int(matched_race["meeting_key"])
            if not race_meta:
                country = str(matched_race.get("country_name") or "").strip()
                race_name = f"{country} Grand Prix" if country else race_name
        else:
            raise KeyError(f"Round {round_num} not found in OpenF1 season {year}.")

    allowed_names = SESSION_NAME_MAP[sess_norm]
    meeting_sessions = [s for s in sessions if int(s.get("meeting_key", -1)) == meeting_key]
    for s in meeting_sessions:
        if str(s.get("session_name", "")).strip() in allowed_names:
            return s, race_name

    raise KeyError(f"Session '{sess_norm}' not found for {year} Round {round_num} ({race_name}).")


def _openf1_driver_map(session_key: int) -> dict[int, dict[str, Any]]:
    raw = _openf1_get(
        "drivers",
        {"session_key": session_key},
        OPENF1_CACHE_DIR / f"drivers_{session_key}.json",
    )
    by_num: dict[int, dict[str, Any]] = {}
    for row in raw:
        num = row.get("driver_number")
        if num is None:
            continue
        code = str(row.get("name_acronym") or "").strip().upper()
        if not code:
            continue
        full_name = str(row.get("full_name") or row.get("broadcast_name") or code).strip()
        # Title-case ALL CAPS names like "Lando NORRIS" -> keep readable if mixed, else title()
        if full_name.isupper():
            full_name = full_name.title()
        by_num[int(num)] = {
            "driver_number": int(num),
            "code": code,
            "name": full_name,
            "team": str(row.get("team_name") or "Unknown").strip(),
            "color": _normalize_color(row.get("team_colour")),
        }
    return by_num


def _openf1_session_drivers(year: int, round_num: int, sess_norm: str) -> dict[str, Any]:
    sess_info, race_name = _openf1_resolve_session(year, round_num, sess_norm)
    session_key = int(sess_info["session_key"])
    drv_map = _openf1_driver_map(session_key)
    laps = _openf1_get(
        "laps",
        {"session_key": session_key},
        OPENF1_CACHE_DIR / f"laps_{session_key}.json",
    )
    if not laps:
        raise KeyError(f"No lap data available for {year} R{round_num} {sess_norm}.")

    best_by_num: dict[int, float] = {}
    for lap in laps:
        num = lap.get("driver_number")
        dur = lap.get("lap_duration")
        if num is None or dur is None:
            continue
        try:
            ms = float(dur) * 1000.0
        except (TypeError, ValueError):
            continue
        if ms <= 0:
            continue
        num_i = int(num)
        if num_i not in best_by_num or ms < best_by_num[num_i]:
            best_by_num[num_i] = ms

    drivers_out: list[dict[str, Any]] = []
    seen_codes: set[str] = set()
    for num, info in drv_map.items():
        code = info["code"]
        if code in seen_codes:
            continue
        seen_codes.add(code)
        best_ms = best_by_num.get(num)
        drivers_out.append(
            {
                "driver_code": code,
                "driver_name": info["name"],
                "constructor_name": info["team"],
                "team_color": info["color"],
                "fastest_lap_ms": round(best_ms, 1) if best_ms is not None else None,
                "fastest_lap_str": _format_lap_time(best_ms),
            }
        )

    drivers_out.sort(
        key=lambda d: (
            d["fastest_lap_ms"] is None,
            d["fastest_lap_ms"] if d["fastest_lap_ms"] is not None else float("inf"),
            d["driver_code"],
        )
    )
    return {
        "season": year,
        "round": round_num,
        "session": sess_norm,
        "race_name": race_name,
        "drivers": drivers_out,
    }


def _openf1_fastest_lap_telemetry(
    session_key: int,
    driver_num: int,
    driver_code: str,
    laps: list[dict[str, Any]],
) -> tuple[dict[str, Any], np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    drv_laps = [
        l for l in laps
        if l.get("driver_number") == driver_num
        and l.get("lap_duration") is not None
        and float(l["lap_duration"]) > 0
        and l.get("date_start")
    ]
    if not drv_laps:
        raise KeyError(f"No valid timed laps for driver '{driver_code}' in session {session_key}.")

    fastest = min(drv_laps, key=lambda l: float(l["lap_duration"]))
    lap_num = int(fastest["lap_number"])
    lap_dur_s = float(fastest["lap_duration"])
    start_dt = _parse_iso(str(fastest["date_start"]))
    end_dt = start_dt + timedelta(seconds=lap_dur_s + 0.5)

    start_utc = (start_dt - timedelta(seconds=0.5)).astimezone(timezone.utc)
    end_utc = end_dt.astimezone(timezone.utc)
    car_rows = _openf1_get(
        "car_data",
        {
            "session_key": session_key,
            "driver_number": driver_num,
            "date>=": start_utc.strftime("%Y-%m-%dT%H:%M:%S"),
            "date<=": end_utc.strftime("%Y-%m-%dT%H:%M:%S"),
        },
        OPENF1_CACHE_DIR / f"car_data_{session_key}_{driver_num}_{lap_num}.json",
    )
    if len(car_rows) < 10:
        raise KeyError(f"Insufficient telemetry samples for driver '{driver_code}' lap {lap_num}.")

    # Sort by timestamp and extract arrays
    parsed: list[tuple[float, float, float, float]] = []
    for row in car_rows:
        ts = row.get("date")
        spd = row.get("speed")
        if not ts or spd is None:
            continue
        t_rel = (_parse_iso(str(ts)) - start_dt).total_seconds()
        if t_rel < -0.2 or t_rel > lap_dur_s + 0.25:
            continue
        thr = float(row.get("throttle") or 0.0)
        brk_raw = float(row.get("brake") or 0.0)
        brk = brk_raw * 100.0 if brk_raw <= 1.0 else brk_raw
        parsed.append((t_rel, float(spd), float(np.clip(thr, 0.0, 100.0)), float(np.clip(brk, 0.0, 100.0))))

    if len(parsed) < 10:
        raise KeyError(f"Insufficient in-lap telemetry samples for driver '{driver_code}'.")

    parsed.sort(key=lambda x: x[0])
    arr = np.asarray(parsed, dtype=float)
    t_s = arr[:, 0]
    t_s = t_s - t_s[0]
    speed = arr[:, 1]
    throttle = arr[:, 2]
    brake = arr[:, 3]

    # Integrate distance (meters) from speed (km/h -> m/s) * dt using trapezoidal rule
    dt = np.diff(t_s, prepend=t_s[0])
    dt = np.maximum(dt, 0.0)
    speed_ms = speed / 3.6
    ds = np.zeros_like(speed_ms)
    if len(speed_ms) > 1:
        ds[1:] = 0.5 * (speed_ms[:-1] + speed_ms[1:]) * dt[1:]
    dist = np.cumsum(ds)

    # Ensure strictly increasing distance for clean 1D interpolation
    keep = np.concatenate(([True], np.diff(dist) > 1e-6))
    if keep.sum() < 5:
        raise KeyError(f"Degenerate distance telemetry for driver '{driver_code}'.")

    return fastest, dist[keep], speed[keep], throttle[keep], brake[keep], t_s[keep]


def _openf1_lap_comparison(
    year: int,
    round_num: int,
    driver1: str,
    driver2: str,
    sess_norm: str,
) -> dict[str, Any]:
    sess_info, race_name = _openf1_resolve_session(year, round_num, sess_norm)
    session_key = int(sess_info["session_key"])
    drv_map = _openf1_driver_map(session_key)
    code_to_num = {info["code"]: num for num, info in drv_map.items()}

    if driver1 not in code_to_num:
        raise KeyError(f"Driver '{driver1}' not found in {year} R{round_num} {sess_norm}.")
    if driver2 not in code_to_num:
        raise KeyError(f"Driver '{driver2}' not found in {year} R{round_num} {sess_norm}.")

    laps = _openf1_get(
        "laps",
        {"session_key": session_key},
        OPENF1_CACHE_DIR / f"laps_{session_key}.json",
    )
    if not laps:
        raise KeyError(f"No lap data available for {year} R{round_num} {sess_norm}.")

    num1 = code_to_num[driver1]
    num2 = code_to_num[driver2]

    lap1, d1_dist, d1_spd, d1_thr, d1_brk, d1_t = _openf1_fastest_lap_telemetry(
        session_key, num1, driver1, laps
    )
    lap2, d2_dist, d2_spd, d2_thr, d2_brk, d2_t = _openf1_fastest_lap_telemetry(
        session_key, num2, driver2, laps
    )

    # Normalize integrated lap lengths to their average so finish lines align cleanly
    common_len = 0.5 * (float(d1_dist[-1]) + float(d2_dist[-1]))
    if common_len <= 100.0:
        raise ValueError("Invalid integrated lap distance for selected laps.")

    d1_dist_norm = d1_dist * (common_len / float(d1_dist[-1]))
    d2_dist_norm = d2_dist * (common_len / float(d2_dist[-1]))

    grid = np.linspace(0.0, common_len, INTERP_POINTS)
    d1_speed_i = np.interp(grid, d1_dist_norm, d1_spd)
    d2_speed_i = np.interp(grid, d2_dist_norm, d2_spd)
    d1_thr_i = np.interp(grid, d1_dist_norm, d1_thr)
    d2_thr_i = np.interp(grid, d2_dist_norm, d2_thr)
    d1_brk_i = np.interp(grid, d1_dist_norm, d1_brk)
    d2_brk_i = np.interp(grid, d2_dist_norm, d2_brk)
    d1_t_i = np.interp(grid, d1_dist_norm, d1_t)
    d2_t_i = np.interp(grid, d2_dist_norm, d2_t)

    # Positive delta_s => driver2 slower / behind driver1
    delta_s = d2_t_i - d1_t_i

    lap1_ms = float(lap1["lap_duration"]) * 1000.0
    lap2_ms = float(lap2["lap_duration"]) * 1000.0
    lap_delta_ms = round(lap2_ms - lap1_ms, 1)

    info1 = drv_map[num1]
    info2 = drv_map[num2]

    return {
        "season": year,
        "round": round_num,
        "session": sess_norm,
        "race_name": race_name,
        "driver1": {
            "code": driver1,
            "name": info1["name"],
            "team": info1["team"],
            "color": info1["color"],
            "lap_time_ms": round(lap1_ms, 1),
            "lap_time_str": _format_lap_time(lap1_ms) or "",
        },
        "driver2": {
            "code": driver2,
            "name": info2["name"],
            "team": info2["team"],
            "color": info2["color"],
            "lap_time_ms": round(lap2_ms, 1),
            "lap_time_str": _format_lap_time(lap2_ms) or "",
        },
        "lap_delta_ms": lap_delta_ms,
        "distance": [round(float(x), 1) for x in grid],
        "d1_speed": [round(float(x), 1) for x in d1_speed_i],
        "d2_speed": [round(float(x), 1) for x in d2_speed_i],
        "d1_throttle": [round(float(x), 1) for x in d1_thr_i],
        "d2_throttle": [round(float(x), 1) for x in d2_thr_i],
        "d1_brake": [round(float(x), 1) for x in d1_brk_i],
        "d2_brake": [round(float(x), 1) for x in d2_brk_i],
        "delta_s": [round(float(x), 3) for x in delta_s],
    }


def _openf1_session_pace(year: int, round_num: int, sess_norm: str) -> dict[str, Any]:
    sess_info, race_name = _openf1_resolve_session(year, round_num, sess_norm)
    session_key = int(sess_info["session_key"])
    drv_map = _openf1_driver_map(session_key)
    laps = _openf1_get(
        "laps",
        {"session_key": session_key},
        OPENF1_CACHE_DIR / f"laps_{session_key}.json",
    )
    stints = _openf1_get(
        "stints",
        {"session_key": session_key},
        OPENF1_CACHE_DIR / f"stints_{session_key}.json",
    )
    if not laps:
        raise KeyError(f"No lap data available for {year} R{round_num} {sess_norm}.")

    # Build driver ordering by total laps completed desc, then average lap time asc
    laps_by_num: dict[int, list[dict[str, Any]]] = {}
    for l in laps:
        num = l.get("driver_number")
        if num is not None:
            laps_by_num.setdefault(int(num), []).append(l)

    def _drv_sort_key(num: int) -> tuple[int, float, int]:
        dl = laps_by_num.get(num, [])
        durs = [float(x["lap_duration"]) for x in dl if x.get("lap_duration")]
        return (-len(dl), float(np.median(durs)) if durs else float("inf"), num)

    ordered_nums = sorted(drv_map.keys(), key=_drv_sort_key)
    order_idx = {drv_map[n]["code"]: i for i, n in enumerate(ordered_nums)}

    # 1. Stints
    stints_by_num: dict[int, list[dict[str, Any]]] = {}
    stints_out: list[dict[str, Any]] = []
    for st in stints:
        num = st.get("driver_number")
        st_num = st.get("stint_number")
        lap_start = st.get("lap_start")
        lap_end = st.get("lap_end")
        if num is None or st_num is None or lap_start is None or lap_end is None:
            continue
        num_i = int(num)
        info = drv_map.get(num_i)
        if not info:
            continue
        comp = str(st.get("compound") or "UNKNOWN").strip().upper()
        if not comp or comp == "NONE":
            comp = "UNKNOWN"
        ls_i = int(lap_start)
        le_i = int(lap_end)
        tyre_age_start = int(st.get("tyre_age_at_start") or 0)
        stints_by_num.setdefault(num_i, []).append(
            {
                "lap_start": ls_i,
                "lap_end": le_i,
                "compound": comp,
                "tyre_age_at_start": tyre_age_start,
            }
        )
        stints_out.append(
            {
                "driver_code": info["code"],
                "team_color": info["color"],
                "stint_number": int(st_num),
                "compound": comp,
                "lap_start": ls_i,
                "lap_end": le_i,
                "lap_count": max(1, le_i - ls_i + 1),
            }
        )
    stints_out.sort(key=lambda s: (order_idx.get(s["driver_code"], 999), s["stint_number"]))

    # Identify pit-in laps (the lap immediately before a pit-out lap for the same driver)
    pit_in_laps: set[tuple[int, int]] = set()
    for l in laps:
        if l.get("is_pit_out_lap") and l.get("driver_number") is not None and l.get("lap_number") is not None:
            ln = int(l["lap_number"])
            if ln > 1:
                pit_in_laps.add((int(l["driver_number"]), ln - 1))

    # 2. Clean laps (exclude pit in/out laps, missing durations, and > 107% of session median)
    candidate_laps: list[tuple[int, int, float]] = []
    for l in laps:
        num = l.get("driver_number")
        ln = l.get("lap_number")
        dur = l.get("lap_duration")
        if num is None or ln is None or dur is None:
            continue
        num_i = int(num)
        ln_i = int(ln)
        if num_i not in drv_map:
            continue
        if l.get("is_pit_out_lap") or (num_i, ln_i) in pit_in_laps:
            continue
        # Skip lap 1 standing start in races
        if sess_norm in ("R", "S") and ln_i == 1:
            continue
        dur_f = float(dur)
        if dur_f <= 0:
            continue
        candidate_laps.append((num_i, ln_i, dur_f))

    threshold_s = float("inf")
    if candidate_laps:
        median_s = float(np.median([x[2] for x in candidate_laps]))
        threshold_s = median_s * 1.07

    laps_out: list[dict[str, Any]] = []
    for num_i, ln_i, dur_f in candidate_laps:
        if dur_f > threshold_s:
            continue
        info = drv_map[num_i]
        compound = "UNKNOWN"
        tyre_life: int | None = None
        for st in stints_by_num.get(num_i, []):
            if st["lap_start"] <= ln_i <= st["lap_end"]:
                compound = st["compound"]
                tyre_life = st["tyre_age_at_start"] + (ln_i - st["lap_start"]) + 1
                break
        laps_out.append(
            {
                "driver_code": info["code"],
                "team_color": info["color"],
                "lap_number": ln_i,
                "lap_time_s": round(dur_f, 3),
                "compound": compound,
                "tyre_life": tyre_life,
            }
        )

    laps_out.sort(key=lambda l: (order_idx.get(l["driver_code"], 999), l["lap_number"]))

    return {
        "season": year,
        "round": round_num,
        "session": sess_norm,
        "race_name": race_name,
        "stints": stints_out,
        "laps": laps_out,
    }


# ---------------------------------------------------------------------------
# Optional FastF1 backend (automatically used when F1_USERNAME & F1_PASSWORD set)
# ---------------------------------------------------------------------------


def _load_fastf1_session(year: int, round_num: int, sess_norm: str, need_telemetry: bool) -> Any:
    cache_key = (year, round_num, sess_norm)
    cached = _SESSION_CACHE.get(cache_key)
    if cached is not None:
        session_obj, has_tel = cached
        if has_tel or not need_telemetry:
            return session_obj

    try:
        session = fastf1.get_session(year, round_num, sess_norm)
        session.load(laps=True, telemetry=need_telemetry, weather=False, messages=False)
        laps_df = session.laps
    except Exception as exc:
        raise KeyError(
            f"Could not load FastF1 session ({year} R{round_num} {sess_norm}): {exc}"
        ) from exc

    if laps_df is None or laps_df.empty:
        raise KeyError(f"No lap data available for {year} R{round_num} {sess_norm}.")

    if len(_SESSION_CACHE) >= _MAX_SESSION_CACHE and cache_key not in _SESSION_CACHE:
        _SESSION_CACHE.pop(next(iter(_SESSION_CACHE)), None)
    _SESSION_CACHE[cache_key] = (session, need_telemetry)
    return session


def _fastf1_driver_meta(session: Any) -> dict[str, dict[str, str]]:
    meta: dict[str, dict[str, str]] = {}
    results = getattr(session, "results", None)
    if results is not None and not results.empty:
        for _, row in results.iterrows():
            code = str(row.get("Abbreviation", "") or "").strip().upper()
            if not code or code == "NAN":
                continue
            full_name = str(row.get("FullName", "") or "").strip()
            if not full_name or full_name.lower() == "nan":
                full_name = code
            team = str(row.get("TeamName", "") or "Unknown").strip()
            meta[code] = {
                "name": full_name,
                "team": team,
                "color": _normalize_color(row.get("TeamColor")),
            }
    return meta


def _pick_driver_laps(laps: Any, driver_code: str) -> Any:
    if hasattr(laps, "pick_drivers"):
        return laps.pick_drivers(driver_code)
    return laps.pick_driver(driver_code)


def _fastf1_race_name(session: Any, year: int, round_num: int) -> str:
    event = getattr(session, "event", None)
    if event is not None:
        name = event.get("EventName") if hasattr(event, "get") else getattr(event, "EventName", None)
        if name and str(name).lower() != "nan":
            return str(name)
    return f"{year} Round {round_num}"


def _fastf1_session_drivers(year: int, round_num: int, sess_norm: str) -> dict[str, Any]:
    session = _load_fastf1_session(year, round_num, sess_norm, need_telemetry=False)
    laps = session.laps
    driver_meta = _fastf1_driver_meta(session)
    lap_codes = [str(c).strip().upper() for c in laps["Driver"].dropna().unique().tolist() if str(c).strip()]
    all_codes = list(dict.fromkeys(lap_codes + list(driver_meta.keys())))

    drivers_out: list[dict[str, Any]] = []
    for code in all_codes:
        drv_laps = _pick_driver_laps(laps, code)
        fastest_ms: float | None = None
        if drv_laps is not None and not drv_laps.empty:
            valid_times = drv_laps["LapTime"].dropna()
            if not valid_times.empty:
                fastest_ms = _td_to_ms(valid_times.min())
        info = driver_meta.get(code, {})
        drivers_out.append(
            {
                "driver_code": code,
                "driver_name": info.get("name") or code,
                "constructor_name": info.get("team") or "Unknown",
                "team_color": info.get("color") or DEFAULT_TEAM_COLOR,
                "fastest_lap_ms": round(fastest_ms, 1) if fastest_ms is not None else None,
                "fastest_lap_str": _format_lap_time(fastest_ms),
            }
        )
    drivers_out.sort(
        key=lambda d: (
            d["fastest_lap_ms"] is None,
            d["fastest_lap_ms"] if d["fastest_lap_ms"] is not None else float("inf"),
            d["driver_code"],
        )
    )
    return {
        "season": year,
        "round": round_num,
        "session": sess_norm,
        "race_name": _fastf1_race_name(session, year, round_num),
        "drivers": drivers_out,
    }


def _fastf1_lap_comparison(
    year: int, round_num: int, driver1: str, driver2: str, sess_norm: str
) -> dict[str, Any]:
    session = _load_fastf1_session(year, round_num, sess_norm, need_telemetry=True)
    laps = session.laps
    driver_meta = _fastf1_driver_meta(session)

    def _extract(code: str) -> tuple[Any, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        dlaps = _pick_driver_laps(laps, code).dropna(subset=["LapTime"])
        if dlaps.empty:
            raise KeyError(f"No valid timed laps for '{code}'.")
        lap = dlaps.pick_fastest()
        car = lap.get_car_data().add_distance()
        df = car[["Distance", "Speed", "Throttle", "Brake", "Time"]].dropna(subset=["Distance", "Speed", "Time"])
        df = df.sort_values("Distance").drop_duplicates(subset=["Distance"], keep="first")
        dist = df["Distance"].to_numpy(dtype=float)
        spd = df["Speed"].to_numpy(dtype=float)
        thr = np.clip(pd.to_numeric(df["Throttle"], errors="coerce").fillna(0.0).to_numpy(dtype=float), 0.0, 100.0)
        brk_s = df["Brake"]
        brk = brk_s.astype(float).to_numpy() * 100.0 if brk_s.dtype == bool else pd.to_numeric(brk_s, errors="coerce").fillna(0.0).to_numpy(dtype=float)
        if len(brk) and np.nanmax(brk) <= 1.0:
            brk = brk * 100.0
        brk = np.clip(brk, 0.0, 100.0)
        t_s = pd.to_timedelta(df["Time"]).dt.total_seconds().to_numpy(dtype=float)
        return lap, dist, spd, thr, brk, t_s - t_s[0]

    lap1, d1_dist, d1_spd, d1_thr, d1_brk, d1_t = _extract(driver1)
    lap2, d2_dist, d2_spd, d2_thr, d2_brk, d2_t = _extract(driver2)
    min_d = max(float(d1_dist.min()), float(d2_dist.min()))
    max_d = min(float(d1_dist.max()), float(d2_dist.max()))
    grid = np.linspace(min_d, max_d, INTERP_POINTS)

    lap1_ms = _td_to_ms(lap1["LapTime"]) or 0.0
    lap2_ms = _td_to_ms(lap2["LapTime"]) or 0.0
    info1 = driver_meta.get(driver1, {})
    info2 = driver_meta.get(driver2, {})

    return {
        "season": year,
        "round": round_num,
        "session": sess_norm,
        "race_name": _fastf1_race_name(session, year, round_num),
        "driver1": {
            "code": driver1,
            "name": info1.get("name") or driver1,
            "team": info1.get("team") or "Unknown",
            "color": info1.get("color") or DEFAULT_TEAM_COLOR,
            "lap_time_ms": round(lap1_ms, 1),
            "lap_time_str": _format_lap_time(lap1_ms) or "",
        },
        "driver2": {
            "code": driver2,
            "name": info2.get("name") or driver2,
            "team": info2.get("team") or "Unknown",
            "color": info2.get("color") or DEFAULT_TEAM_COLOR,
            "lap_time_ms": round(lap2_ms, 1),
            "lap_time_str": _format_lap_time(lap2_ms) or "",
        },
        "lap_delta_ms": round(lap2_ms - lap1_ms, 1),
        "distance": [round(float(x), 1) for x in grid],
        "d1_speed": [round(float(x), 1) for x in np.interp(grid, d1_dist, d1_spd)],
        "d2_speed": [round(float(x), 1) for x in np.interp(grid, d2_dist, d2_spd)],
        "d1_throttle": [round(float(x), 1) for x in np.interp(grid, d1_dist, d1_thr)],
        "d2_throttle": [round(float(x), 1) for x in np.interp(grid, d2_dist, d2_thr)],
        "d1_brake": [round(float(x), 1) for x in np.interp(grid, d1_dist, d1_brk)],
        "d2_brake": [round(float(x), 1) for x in np.interp(grid, d2_dist, d2_brk)],
        "delta_s": [round(float(x), 3) for x in (np.interp(grid, d2_dist, d2_t) - np.interp(grid, d1_dist, d1_t))],
    }


def _fastf1_session_pace(year: int, round_num: int, sess_norm: str) -> dict[str, Any]:
    session = _load_fastf1_session(year, round_num, sess_norm, need_telemetry=False)
    laps = session.laps.copy()
    driver_meta = _fastf1_driver_meta(session)

    stints_out: list[dict[str, Any]] = []
    if "Stint" in laps.columns and "LapNumber" in laps.columns:
        stint_df = laps.dropna(subset=["Driver", "Stint", "LapNumber"]).copy()
        stint_df["Driver"] = stint_df["Driver"].astype(str).str.strip().str.upper()
        for (code, st_num), grp in stint_df.groupby(["Driver", "Stint"], sort=False):
            ls_i = int(grp["LapNumber"].min())
            le_i = int(grp["LapNumber"].max())
            comp = str(grp["Compound"].dropna().iloc[0]).upper() if "Compound" in grp.columns and not grp["Compound"].dropna().empty else "UNKNOWN"
            info = driver_meta.get(str(code), {})
            stints_out.append(
                {
                    "driver_code": str(code),
                    "team_color": info.get("color") or DEFAULT_TEAM_COLOR,
                    "stint_number": int(st_num),
                    "compound": comp,
                    "lap_start": ls_i,
                    "lap_end": le_i,
                    "lap_count": max(1, le_i - ls_i + 1),
                }
            )

    clean = laps.dropna(subset=["Driver", "LapNumber", "LapTime"]).copy()
    if "PitInTime" in clean.columns:
        clean = clean[clean["PitInTime"].isna()]
    if "PitOutTime" in clean.columns:
        clean = clean[clean["PitOutTime"].isna()]
    if "IsAccurate" in clean.columns:
        clean = clean[clean["IsAccurate"].fillna(False).astype(bool)]
    clean["lap_time_s"] = pd.to_timedelta(clean["LapTime"]).dt.total_seconds()
    clean = clean[clean["lap_time_s"] > 0]
    if not clean.empty:
        clean = clean[clean["lap_time_s"] <= float(clean["lap_time_s"].median()) * 1.07]

    laps_out: list[dict[str, Any]] = []
    for _, row in clean.iterrows():
        code = str(row["Driver"]).strip().upper()
        info = driver_meta.get(code, {})
        comp = str(row.get("Compound") or "UNKNOWN").upper()
        tyre_life = int(row["TyreLife"]) if pd.notna(row.get("TyreLife")) else None
        laps_out.append(
            {
                "driver_code": code,
                "team_color": info.get("color") or DEFAULT_TEAM_COLOR,
                "lap_number": int(row["LapNumber"]),
                "lap_time_s": round(float(row["lap_time_s"]), 3),
                "compound": comp,
                "tyre_life": tyre_life,
            }
        )

    return {
        "season": year,
        "round": round_num,
        "session": sess_norm,
        "race_name": _fastf1_race_name(session, year, round_num),
        "stints": stints_out,
        "laps": laps_out,
    }


# ---------------------------------------------------------------------------
# Public API (OpenF1 default, FastF1 automatically active when F1 creds set)
# ---------------------------------------------------------------------------


def get_session_drivers(year: int, round_num: int, session_type: str = "Q") -> dict[str, Any]:
    year = int(year)
    round_num = int(round_num)
    sess_norm = _normalize_session(session_type)
    cache_key = ("drivers", year, round_num, sess_norm)
    if cache_key in _RESULT_CACHE:
        return _RESULT_CACHE[cache_key]

    if _use_fastf1_primary():
        try:
            return _cache_put(cache_key, _fastf1_session_drivers(year, round_num, sess_norm))
        except Exception as exc:
            logger.warning("FastF1 drivers failed, falling back to OpenF1: %s", exc)

    return _cache_put(cache_key, _openf1_session_drivers(year, round_num, sess_norm))


def get_lap_comparison(
    year: int,
    round_num: int,
    driver1: str,
    driver2: str,
    session_type: str = "Q",
) -> dict[str, Any]:
    year = int(year)
    round_num = int(round_num)
    sess_norm = _normalize_session(session_type)
    d1_code = str(driver1 or "").strip().upper()
    d2_code = str(driver2 or "").strip().upper()
    if not d1_code or not d2_code:
        raise ValueError("Both driver1 and driver2 codes are required.")

    cache_key = ("compare", year, round_num, sess_norm, d1_code, d2_code)
    if cache_key in _RESULT_CACHE:
        return _RESULT_CACHE[cache_key]

    if _use_fastf1_primary():
        try:
            return _cache_put(
                cache_key,
                _fastf1_lap_comparison(year, round_num, d1_code, d2_code, sess_norm),
            )
        except Exception as exc:
            logger.warning("FastF1 compare failed, falling back to OpenF1: %s", exc)

    return _cache_put(
        cache_key,
        _openf1_lap_comparison(year, round_num, d1_code, d2_code, sess_norm),
    )


def get_session_pace(year: int, round_num: int, session_type: str = "R") -> dict[str, Any]:
    year = int(year)
    round_num = int(round_num)
    sess_norm = _normalize_session(session_type)
    cache_key = ("pace", year, round_num, sess_norm)
    if cache_key in _RESULT_CACHE:
        return _RESULT_CACHE[cache_key]

    if _use_fastf1_primary():
        try:
            return _cache_put(cache_key, _fastf1_session_pace(year, round_num, sess_norm))
        except Exception as exc:
            logger.warning("FastF1 pace failed, falling back to OpenF1: %s", exc)

    return _cache_put(cache_key, _openf1_session_pace(year, round_num, sess_norm))
