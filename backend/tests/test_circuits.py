"""End-to-end verification tests for the Circuit Globe Analytics API."""

from __future__ import annotations

import json
import math

import pandas as pd
from fastapi.testclient import TestClient

from app.config import HISTORY_PARQUET
from app.main import app

client = TestClient(app)


def test_list_circuits_all_have_valid_coordinates_and_metadata() -> None:
    resp = client.get("/api/circuits")
    assert resp.status_code == 200
    body = resp.json()

    # Ensure strict JSON without NaN/Inf
    json.dumps(body, allow_nan=False)

    circuits = body["circuits"]
    assert isinstance(circuits, list) and len(circuits) >= 25

    df = pd.read_parquet(HISTORY_PARQUET)
    expected_ids = set(df["circuit_id"].dropna().unique())
    returned_ids = {c["circuit_id"] for c in circuits}
    assert expected_ids == returned_ids, (
        f"Circuit ID mismatch: missing={expected_ids - returned_ids}, extra={returned_ids - expected_ids}"
    )

    for c in circuits:
        lat = c["lat"]
        lng = c["lng"]
        assert isinstance(lat, (int, float)) and not math.isnan(lat)
        assert isinstance(lng, (int, float)) and not math.isnan(lng)
        assert -90.0 <= lat <= 90.0, f"Invalid lat for {c['circuit_id']}: {lat}"
        assert -180.0 <= lng <= 180.0, f"Invalid lng for {c['circuit_id']}: {lng}"
        assert not (lat == 0.0 and lng == 0.0), f"Zero coords for {c['circuit_id']}"
        assert c["track_type"] in {"Permanent", "Street", "Hybrid"}
        assert c["length_km"] > 0.0
        assert c["corners"] > 0
        assert c["races_count"] >= 1
        assert 0.0 <= c["pole_to_win_pct"] <= 100.0
        assert 0.0 <= c["avg_dnf_rate"] <= 100.0


def test_circuit_detail_all_circuits_valid_and_rich() -> None:
    list_resp = client.get("/api/circuits")
    assert list_resp.status_code == 200
    circuits = list_resp.json()["circuits"]

    for item in circuits:
        cid = item["circuit_id"]
        resp = client.get(f"/api/circuits/{cid}")
        assert resp.status_code == 200, f"Failed detail for circuit_id={cid}: {resp.text}"
        detail = resp.json()

        # Strict JSON serialization check
        json.dumps(detail, allow_nan=False)

        assert detail["circuit_id"] == cid
        assert detail["races_count"] >= 1
        assert 0.0 <= detail["pole_to_win_pct"] <= 100.0
        assert 0.0 <= detail["avg_dnf_rate"] <= 100.0
        assert detail["avg_winner_grid"] >= 1.0
        assert detail["first_gp"] >= 1950
        assert detail["lap_record"]["time"]
        assert len(detail["top_drivers"]) >= 1
        assert len(detail["top_constructors"]) >= 1
        assert len(detail["recent_winners"]) >= 1
        assert len(detail["facts"]) >= 3


def test_circuit_detail_monaco_stats() -> None:
    resp = client.get("/api/circuits/monaco")
    assert resp.status_code == 200
    d = resp.json()
    assert d["circuit_id"] == "monaco"
    assert d["track_type"] == "Street"
    assert d["races_count"] >= 5
    assert len(d["fastest_quali_laps"]) >= 1
    seasons = [w["season"] for w in d["recent_winners"]]
    assert seasons == sorted(seasons, reverse=True), "recent_winners should be sorted descending by season"


def test_unknown_circuit_returns_404() -> None:
    resp = client.get("/api/circuits/does_not_exist_circuit")
    assert resp.status_code == 404
