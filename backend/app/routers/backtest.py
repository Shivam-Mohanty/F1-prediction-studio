from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..ml.backtest import run_backtest
from ..schemas import BacktestResponse

router = APIRouter(tags=["backtest"])


@router.get("/backtest/{year}", response_model=BacktestResponse)
def get_season_backtest(
    year: int,
    force: bool = Query(default=False, description="Force recomputation of walk-forward backtest."),
) -> BacktestResponse:
    try:
        result = run_backtest(season=year, force_recompute=force)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, ValueError, LookupError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return BacktestResponse(**result)
