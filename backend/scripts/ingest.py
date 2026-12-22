"""CLI script to ingest historical F1 data from Jolpica-F1 into backend/cache."""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

# Ensure backend/ is on sys.path when invoked as `python backend/scripts/ingest.py`
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import END_SEASON, HISTORY_PARQUET, RACES_JSON, START_SEASON
from app.data.jolpica import ingest_all


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest F1 race & qualifying history from Jolpica-F1.")
    parser.add_argument("--start-season", type=int, default=START_SEASON, help="First season to fetch (default: 2018)")
    parser.add_argument("--end-season", type=int, default=END_SEASON, help="Last season to fetch (default: 2026)")
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    df, races = ingest_all(start_season=args.start_season, end_season=args.end_season)
    seasons = sorted(df["season"].unique().tolist()) if not df.empty else []
    races_with_results = sum(1 for r in races if r["has_results"])
    races_with_quali = sum(1 for r in races if r["has_quali"])

    print(f"Saved {len(df)} driver-race rows across seasons {seasons} to {HISTORY_PARQUET}")
    print(f"Saved {len(races)} races ({races_with_results} with results, {races_with_quali} with quali) to {RACES_JSON}")


if __name__ == "__main__":
    main()

