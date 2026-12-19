
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

VALID_PAYLOAD = {
    "last_observation_timestamp": "2010-11-26T20:00:00",
    "recent_energy_kwh": [1.5] * 168
}


def test_health():
    response = client.get("/health")
    assert response.status_code == 200


def test_valid_history_prediction():
    response = client.post(
        "/predict-from-history",
        json=VALID_PAYLOAD
    )

    assert response.status_code == 200
    data = response.json()

    assert data["model"] == "LightGBM"
    assert data["input_hours"] == 168
    assert data["predicted_energy_kwh"] >= 0


def test_reject_short_history():
    payload = VALID_PAYLOAD.copy()
    payload["recent_energy_kwh"] = [1.5] * 167

    response = client.post("/predict-from-history", json=payload)
    assert response.status_code == 422


def test_reject_negative_energy():
    payload = VALID_PAYLOAD.copy()
    payload["recent_energy_kwh"] = [1.5] * 167 + [-1.0]

    response = client.post("/predict-from-history", json=payload)
    assert response.status_code == 422


def test_reject_non_hour_timestamp():
    payload = VALID_PAYLOAD.copy()
    payload["last_observation_timestamp"] = "2010-11-26T20:30:00"

    response = client.post("/predict-from-history", json=payload)
    assert response.status_code == 422


def test_reject_timezone_aware_timestamp():
    payload = VALID_PAYLOAD.copy()
    payload["last_observation_timestamp"] = "2010-11-26T20:00:00+06:30"

    response = client.post("/predict-from-history", json=payload)
    assert response.status_code == 422
