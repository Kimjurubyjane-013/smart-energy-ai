
from pathlib import Path
import json
import joblib
import pandas as pd
from datetime import date, datetime, timedelta
from pydantic import Field

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from math import isfinite
from pydantic import field_validator

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = BASE_DIR / "models"

# Load trained model
model = joblib.load(
    MODEL_DIR / "lightgbm_energy_model.pkl"
)

# Load expected feature names
with open(MODEL_DIR / "feature_columns.json", "r") as f:
    feature_columns = json.load(f)

app = FastAPI(
    title="Smart Energy Forecasting API",
    description="Hourly household energy consumption prediction",
    version="1.0.0"
)


class PredictionRequest(BaseModel):
    features: dict[str, float]


@app.get("/api-info")
def home():
    return {
        "message": "Smart Energy Forecasting API is running",
        "model": "LightGBM"
    }


@app.get("/", response_class=FileResponse, include_in_schema=False)
def dashboard_home():
    return FileResponse(Path(__file__).parent / "static" / "index.html", media_type="text/html")


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "model_loaded": model is not None
    }


@app.post("/predict")
def predict(request: PredictionRequest):
    missing = [
        col for col in feature_columns
        if col not in request.features
    ]

    extra = [
        col for col in request.features
        if col not in feature_columns
    ]

    if missing or extra:
        raise HTTPException(
            status_code=400,
            detail={
                "missing_features": missing,
                "unexpected_features": extra
            }
        )

    input_data = pd.DataFrame(
        [[request.features[col] for col in feature_columns]],
        columns=feature_columns
    )

    prediction = float(model.predict(input_data)[0])

    return {
        "predicted_energy_kwh": round(prediction, 4),
        "unit": "kWh",
        "model": "LightGBM"
    }



class HistoryPredictionRequest(BaseModel):
    last_observation_timestamp: datetime

    recent_energy_kwh: list[float] = Field(
        min_length=168,
        max_length=168
    )

    @field_validator("last_observation_timestamp")
    @classmethod
    def validate_timestamp(cls, value):
        if value.tzinfo is not None:
            raise ValueError(
                "Timezone-aware timestamps are not supported."
            )

        if (
            value.minute != 0
            or value.second != 0
            or value.microsecond != 0
        ):
            raise ValueError(
                "Timestamp must be aligned to an exact hour."
            )

        return value

    @field_validator("recent_energy_kwh")
    @classmethod
    def validate_energy_values(cls, values):
        if not all(isfinite(value) for value in values):
            raise ValueError(
                "Energy values must be finite numbers."
            )

        if any(value < 0 for value in values):
            raise ValueError(
                "Energy values cannot be negative."
            )

        return values



@app.post("/predict-from-history")
def predict_from_history(request: HistoryPredictionRequest):

    readings = request.recent_energy_kwh

    if any(value < 0 for value in readings):
        raise HTTPException(
            status_code=400,
            detail="Energy readings cannot be negative"
        )

    next_time = (
        request.last_observation_timestamp
        + timedelta(hours=1)
    )

    values = pd.Series(readings)

    features = {
        "hour": next_time.hour,
        "day": next_time.day,
        "day_of_week": next_time.weekday(),
        "month": next_time.month,
        "is_weekend": int(next_time.weekday() >= 5),

        "hour_sin": __import__("math").sin(
            2 * __import__("math").pi * next_time.hour / 24
        ),
        "hour_cos": __import__("math").cos(
            2 * __import__("math").pi * next_time.hour / 24
        ),
        "month_sin": __import__("math").sin(
            2 * __import__("math").pi * next_time.month / 12
        ),
        "month_cos": __import__("math").cos(
            2 * __import__("math").pi * next_time.month / 12
        ),

        "lag_1": readings[-1],
        "lag_2": readings[-2],
        "lag_3": readings[-3],
        "lag_24": readings[-24],
        "lag_48": readings[-48],
        "lag_168": readings[-168],

        "rolling_mean_24": values.iloc[-24:].mean(),
        "rolling_std_24": values.iloc[-24:].std(),
        "rolling_mean_168": values.mean(),
        "rolling_std_168": values.std()
    }

    input_data = pd.DataFrame(
        [[features[col] for col in feature_columns]],
        columns=feature_columns
    )

    prediction = float(model.predict(input_data)[0])

    return {
        "forecast_for": next_time.isoformat(),
        "predicted_energy_kwh": round(prediction, 4),
        "unit": "kWh",
        "model": "LightGBM",
        "input_hours": 168
    }

# Dashboard assets and historical observations
from functools import lru_cache
from fastapi.staticfiles import StaticFiles


@lru_cache(maxsize=1)
def dashboard_observations():
    data = pd.read_csv(BASE_DIR / "data" / "processed" / "hourly_energy.csv",
                       parse_dates=["datetime"])
    data = data.sort_values("datetime")
    data = data.dropna(subset=["datetime", "energy_kwh"])
    data = data[data["energy_kwh"].map(isfinite) & (data["energy_kwh"] >= 0)]
    if "valid_minutes" in data.columns:
        data = data[data["valid_minutes"] == 60]
    groups = (data["datetime"].diff() != pd.Timedelta(hours=1)).cumsum()
    for _, segment in reversed(list(data.groupby(groups))):
        if len(segment) >= 169:
            return [
                {"timestamp": row.datetime.isoformat(), "energy_kwh": float(row.energy_kwh)}
                for row in segment.tail(169).itertuples()
            ]
    return []


@app.get("/dashboard-data")
def get_dashboard_data():
    try:
        return {"observations": dashboard_observations(), "source": "Bundled household dataset"}
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Historical dataset is unavailable")


@lru_cache(maxsize=1)
def consumption_observations():
    data = pd.read_csv(BASE_DIR / "data" / "processed" / "hourly_energy.csv",
                       parse_dates=["datetime"])
    valid = data["energy_kwh"].notna() & data["energy_kwh"].map(isfinite)
    valid &= data["energy_kwh"] >= 0
    if "valid_minutes" in data.columns:
        valid &= data["valid_minutes"] == 60
    return data.loc[valid, ["datetime", "energy_kwh"]].sort_values("datetime")


@app.get("/consumption-data")
def get_consumption_data(start: date | None = None, end: date | None = None):
    try:
        data = consumption_observations()
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Historical dataset is unavailable")
    if data.empty:
        raise HTTPException(status_code=503, detail="No complete hourly observations are available")
    first = data["datetime"].iloc[0].date()
    last = data["datetime"].iloc[-1].date()
    end = end or last
    if start is None:
        start = max(first, end - timedelta(days=6)) if end >= first + timedelta(days=6) else min(first, end)
    if start > end:
        raise HTTPException(status_code=400, detail="Start date must be on or before end date")
    selected = data[(data["datetime"].dt.date >= start) & (data["datetime"].dt.date <= end)].copy()
    daily = (end - start).days > 7
    if daily:
        trend = selected.groupby(selected["datetime"].dt.normalize())["energy_kwh"].mean()
        points = [{"timestamp": t.isoformat(), "energy_kwh": float(v)} for t, v in trend.items()]
    else:
        points = [{"timestamp": r.datetime.isoformat(), "energy_kwh": float(r.energy_kwh)}
                  for r in selected.itertuples()]
    hours = selected.groupby(selected["datetime"].dt.hour)["energy_kwh"].mean()
    weekdays = selected.groupby(selected["datetime"].dt.day_of_week)["energy_kwh"].mean()
    peaks = selected.nlargest(5, "energy_kwh")
    return {
        "bounds": {"start": first.isoformat(), "end": last.isoformat()},
        "range": {"start": start.isoformat(), "end": end.isoformat()},
        "resolution": "daily_mean" if daily else "hourly",
        "count": len(selected),
        "mean_kwh": float(selected["energy_kwh"].mean()) if len(selected) else None,
        "max_kwh": float(selected["energy_kwh"].max()) if len(selected) else None,
        "trend": points,
        "hourly_profile": [{"hour": int(h), "mean_kwh": float(v)} for h, v in hours.items()],
        "weekday_profile": [{"weekday": int(d), "mean_kwh": float(v)} for d, v in weekdays.items()],
        "peaks": [{"timestamp": r.datetime.isoformat(), "energy_kwh": float(r.energy_kwh)}
                  for r in peaks.itertuples()],
    }


@app.get("/model-insights")
def get_model_insights():
    gains = model.booster_.feature_importance(importance_type="gain")
    return {
        "model": "LightGBM",
        "importance_type": "gain",
        "features": sorted(
            [{"name": name, "gain": float(gain)} for name, gain in zip(feature_columns, gains)],
            key=lambda item: item["gain"], reverse=True
        ),
    }


app.mount("/dashboard", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="dashboard")
