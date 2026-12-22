from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import HISTORY_PARQUET, MODEL_PATH, RACES_JSON
from .routers import backtest, circuits, predict, races, telemetry
from .schemas import HealthResponse

app = FastAPI(title="F1 Analytics & Prediction Studio API")

_default_origins = [
    "http://localhost:5173",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
]
_extra_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[*_default_origins, *_extra_origins],
    allow_origin_regex=os.getenv("CORS_ORIGIN_REGEX", r"https://.*\.vercel\.app"),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthResponse, tags=["health"])
def health() -> HealthResponse:
    data_ready = HISTORY_PARQUET.exists() and RACES_JSON.exists()
    model_ready = MODEL_PATH.exists()
    return HealthResponse(
        status="ok",
        data_ready=data_ready,
        model_ready=model_ready,
    )


app.include_router(races.router, prefix="/api")
app.include_router(predict.router, prefix="/api")
app.include_router(backtest.router, prefix="/api")
app.include_router(telemetry.router, prefix="/api")
app.include_router(circuits.router, prefix="/api")
