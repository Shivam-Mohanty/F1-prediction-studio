# F1 Analytics & Prediction Studio — Backend

FastAPI backend providing historical F1 race data (Jolpica-F1), post-qualifying race win/podium/points predictions with What-If simulations, and walk-forward seasonal backtesting.

## Setup (Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

## 1. Ingest Historical Data

Fetch 2018–present race and qualifying results from Jolpica-F1 and build `backend/cache/f1_history.parquet` and `backend/cache/races.json`:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts/ingest.py
```

## 2. Train the Prediction Model

Train the leak-free `HistGradientBoostingRegressor` and save `backend/cache/predictor_model.joblib`:

```powershell
cd backend
.\.venv\Scripts\python.exe -c "from app.ml.model import train_and_save_model; print(train_and_save_model())"
```

## 3. Start the API Server

```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

Interactive OpenAPI docs will be available at `http://127.0.0.1:8000/docs`.

## Key Endpoints

- `GET /api/health` — Service, dataset, and model readiness check
- `GET /api/seasons` — Available seasons (descending)
- `GET /api/races/{year}` — Season race calendar
- `GET /api/races/{year}/{round_num}` — Race metadata and full driver entries
- `GET /api/predict/{year}/{round_num}` — Post-qualifying calibrated predictions & explainability factors
- `POST /api/predict/{year}/{round_num}/simulate` — What-If simulation (`grid_overrides`, `wet_race`, `dnf_risk_multiplier`)
- `GET /api/backtest/{year}?force=false` — Walk-forward backtest comparing ML model vs qualifying/grid baseline
