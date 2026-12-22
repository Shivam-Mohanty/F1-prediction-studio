from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..data.fastf1_client import (
    get_lap_comparison,
    get_session_drivers,
    get_session_pace,
)
from ..schemas import (
    LapComparisonResponse,
    SessionDriversResponse,
    SessionPaceResponse,
)

router = APIRouter(tags=["telemetry"])


@router.get("/telemetry/{year}/{round_num}/drivers", response_model=SessionDriversResponse)
def get_telemetry_drivers(
    year: int,
    round_num: int,
    session: str = Query(default="Q", description="Session identifier (e.g. Q, R, FP1, FP2, FP3, S, SQ)."),
) -> SessionDriversResponse:
    try:
        result = get_session_drivers(year=year, round_num=round_num, session_type=session)
    except (KeyError, ValueError, LookupError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return SessionDriversResponse(**result)


@router.get("/telemetry/{year}/{round_num}/compare", response_model=LapComparisonResponse)
def compare_driver_laps(
    year: int,
    round_num: int,
    driver1: str = Query(..., description="First driver 3-letter code (e.g. VER)."),
    driver2: str = Query(..., description="Second driver 3-letter code (e.g. NOR)."),
    session: str = Query(default="Q", description="Session identifier (e.g. Q, R, FP2)."),
) -> LapComparisonResponse:
    try:
        result = get_lap_comparison(
            year=year,
            round_num=round_num,
            driver1=driver1,
            driver2=driver2,
            session_type=session,
        )
    except (KeyError, ValueError, LookupError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return LapComparisonResponse(**result)


@router.get("/telemetry/{year}/{round_num}/pace", response_model=SessionPaceResponse)
def get_telemetry_pace(
    year: int,
    round_num: int,
    session: str = Query(default="R", description="Session identifier (e.g. R, FP2, S)."),
) -> SessionPaceResponse:
    try:
        result = get_session_pace(year=year, round_num=round_num, session_type=session)
    except (KeyError, ValueError, LookupError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return SessionPaceResponse(**result)
