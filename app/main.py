
from pathlib import Path
import json
import joblib
import pandas as pd
from datetime import datetime, timedelta
from pydantic import Field

from fastapi import FastAPI, HTTPException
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


@app.get("/")
def home():
    return {
        "message": "Smart Energy Forecasting API is running",
        "model": "LightGBM"
    }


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
