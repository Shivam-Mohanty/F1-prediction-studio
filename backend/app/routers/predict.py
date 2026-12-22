from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..ml.model import predict_race
from ..schemas import PredictResponse, SimulateRequest

router = APIRouter(tags=["predict"])


@router.get("/predict/{year}/{round_num}", response_model=PredictResponse)
def get_race_prediction(year: int, round_num: int) -> PredictResponse:
    try:
        result = predict_race(season=year, round_num=round_num)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, ValueError, LookupError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return PredictResponse(**result)


@router.post("/predict/{year}/{round_num}/simulate", response_model=PredictResponse)
def simulate_race_prediction(
    year: int,
    round_num: int,
    payload: SimulateRequest,
) -> PredictResponse:
    try:
        result = predict_race(
            season=year,
            round_num=round_num,
            grid_overrides=payload.grid_overrides or None,
            wet_race=payload.wet_race,
            dnf_risk_multiplier=payload.dnf_risk_multiplier,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, ValueError, LookupError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return PredictResponse(**result)
