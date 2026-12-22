"""Application configuration and file paths."""

from pathlib import Path

BASE_DIR: Path = Path(__file__).resolve().parent.parent
CACHE_DIR: Path = BASE_DIR / "cache"
HISTORY_PARQUET: Path = CACHE_DIR / "f1_history.parquet"
RACES_JSON: Path = CACHE_DIR / "races.json"
MODEL_PATH: Path = CACHE_DIR / "predictor_model.joblib"

JOLPICA_BASE_URL: str = "https://api.jolpi.ca/ergast/f1"
START_SEASON: int = 2018
END_SEASON: int = 2026

