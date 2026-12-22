"""End-to-end verification tests for Phase 3 (Telemetry & Pace Endpoints)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_telemetry_drivers_qualifying() -> None:
    resp = client.get("/api/telemetry/2025/1/drivers", params={"session": "Q"})
    assert resp.status_code == 200
    body = resp.json()

    assert body["season"] == 2025
    assert body["round"] == 1
    assert body["session"] == "Q"
    assert isinstance(body["race_name"], str) and len(body["race_name"]) > 0

    drivers = body["drivers"]
    assert len(drivers) >= 15

    lap_times = []
    for d in drivers:
        assert isinstance(d["driver_code"], str) and len(d["driver_code"]) >= 2
        assert isinstance(d["driver_name"], str) and len(d["driver_name"]) > 0
        assert isinstance(d["team_color"], str) and d["team_color"].startswith("#")
        if d["fastest_lap_ms"] is not None:
            assert d["fastest_lap_ms"] > 0
            assert d["fastest_lap_str"] is not None
            lap_times.append(d["fastest_lap_ms"])

    assert len(lap_times) >= 10
    assert lap_times == sorted(lap_times), "Drivers should be sorted by fastest lap ascending"


def test_telemetry_lap_comparison() -> None:
    resp = client.get(
        "/api/telemetry/2025/1/compare",
        params={"driver1": "NOR", "driver2": "PIA", "session": "Q"},
    )
    assert resp.status_code == 200
    body = resp.json()

    assert body["season"] == 2025
    assert body["round"] == 1
    assert body["session"] == "Q"
    assert body["driver1"]["code"] == "NOR"
    assert body["driver2"]["code"] == "PIA"
    assert body["driver1"]["color"].startswith("#")
    assert body["driver2"]["color"].startswith("#")
    assert body["driver1"]["lap_time_ms"] > 0
    assert body["driver2"]["lap_time_ms"] > 0

    n = len(body["distance"])
    assert n >= 100, f"Expected ~300 interpolated distance points, got {n}"
    for key in (
        "d1_speed",
        "d2_speed",
        "d1_throttle",
        "d2_throttle",
        "d1_brake",
        "d2_brake",
        "delta_s",
    ):
        assert len(body[key]) == n, f"Length mismatch for {key}: {len(body[key])} != {n}"

    # Distance should be monotonically non-decreasing
    dist = body["distance"]
    assert all(dist[i] <= dist[i + 1] for i in range(n - 1))
    assert dist[-1] > 1000.0

    # Speed >= 0, throttle/brake in [0, 100]
    assert all(0.0 <= s <= 400.0 for s in body["d1_speed"])
    assert all(0.0 <= s <= 400.0 for s in body["d2_speed"])
    assert all(0.0 <= t <= 100.0 for t in body["d1_throttle"])
    assert all(0.0 <= t <= 100.0 for t in body["d2_throttle"])
    assert all(0.0 <= b <= 100.0 for b in body["d1_brake"])
    assert all(0.0 <= b <= 100.0 for b in body["d2_brake"])


def test_telemetry_race_pace_and_stints() -> None:
    resp = client.get("/api/telemetry/2025/1/pace", params={"session": "R"})
    assert resp.status_code == 200
    body = resp.json()

    assert body["season"] == 2025
    assert body["round"] == 1
    assert body["session"] == "R"
    assert len(body["stints"]) > 0
    assert len(body["laps"]) > 0

    for stint in body["stints"][:20]:
        assert stint["team_color"].startswith("#")
        assert stint["lap_start"] >= 1
        assert stint["lap_end"] >= stint["lap_start"]
        assert stint["lap_count"] == stint["lap_end"] - stint["lap_start"] + 1
        assert isinstance(stint["compound"], str) and len(stint["compound"]) > 0

    for lap in body["laps"][:30]:
        assert lap["team_color"].startswith("#")
        assert lap["lap_number"] >= 1
        assert 40.0 <= lap["lap_time_s"] <= 200.0


def test_telemetry_invalid_inputs_return_404() -> None:
    # Invalid session type
    r1 = client.get("/api/telemetry/2025/1/drivers", params={"session": "INVALID_SESSION"})
    assert r1.status_code == 404

    # Invalid driver code in compare
    r2 = client.get(
        "/api/telemetry/2025/1/compare",
        params={"driver1": "ZZZ", "driver2": "NOR", "session": "Q"},
    )
    assert r2.status_code == 404

    # Invalid season/round
    r3 = client.get("/api/telemetry/1900/99/pace", params={"session": "R"})
    assert r3.status_code == 404
