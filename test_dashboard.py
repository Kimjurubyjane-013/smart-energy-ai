from fastapi.testclient import TestClient

from app.main import app


def test_dashboard_homepage_and_asset_paths():
    from html.parser import HTMLParser
    from urllib.parse import urljoin

    class AssetParser(HTMLParser):
        def __init__(self):
            super().__init__()
            self.assets = []

        def handle_starttag(self, tag, attrs):
            attributes = dict(attrs)
            if tag == "link" and attributes.get("rel") in ("icon", "stylesheet"):
                self.assets.append(attributes["href"])
            elif tag in ("script", "img") and "src" in attributes:
                self.assets.append(attributes["src"])

    client = TestClient(app)
    home = client.get("/")
    dashboard = client.get("/dashboard/")
    assert home.status_code == dashboard.status_code == 200
    assert "text/html" in home.headers["content-type"]
    assert home.content == dashboard.content
    parser = AssetParser()
    parser.feed(home.text)
    assert parser.assets
    for page in ("/", "/dashboard/"):
        for asset in parser.assets:
            assert client.get(urljoin(page, asset)).status_code == 200
    assert client.get("/api-info").json() == {
        "message": "Smart Energy Forecasting API is running", "model": "LightGBM"
    }


def test_dashboard_assets():
    client = TestClient(app)
    for path in ("/dashboard/", "/dashboard/styles.css", "/dashboard/app.js",
                 "/dashboard/charts.js", "/dashboard/product.js",
                 "/dashboard/brand.svg", "/dashboard/energy-field.svg",
                 "/dashboard/fonts/inter.woff2", "/dashboard/fonts/space-grotesk.woff2",
                 "/dashboard/fonts/jetbrains-mono.woff2"):
        assert client.get(path).status_code == 200


def test_dashboard_observations():
    client = TestClient(app)
    response = client.get("/dashboard-data")
    assert response.status_code == 200
    rows = response.json()["observations"]
    assert len(rows) == 169
    from datetime import datetime, timedelta
    for previous, current in zip(rows, rows[1:]):
        assert datetime.fromisoformat(current["timestamp"]) - datetime.fromisoformat(previous["timestamp"]) == timedelta(hours=1)
    assert all(row["energy_kwh"] >= 0 for row in rows)


def test_dashboard_data_matches_source_and_forecast():
    import csv
    from datetime import datetime, timedelta
    from pathlib import Path
    import pytest

    client = TestClient(app)
    rows = client.get("/dashboard-data").json()["observations"]
    source = Path(__file__).parent / "data" / "processed" / "hourly_energy.csv"
    with source.open(encoding="utf-8", newline="") as stream:
        readings = {
            datetime.fromisoformat(row["datetime"]): float(row["energy_kwh"])
            for row in csv.DictReader(stream) if row["energy_kwh"]
        }
    for row in rows:
        assert row["energy_kwh"] == pytest.approx(
            readings[datetime.fromisoformat(row["timestamp"])], abs=1e-10
        )
    response = client.post("/predict-from-history", json={
        "last_observation_timestamp": rows[-1]["timestamp"],
        "recent_energy_kwh": [row["energy_kwh"] for row in rows[-168:]],
    })
    assert response.status_code == 200
    forecast = response.json()
    assert datetime.fromisoformat(forecast["forecast_for"]) == (
        datetime.fromisoformat(rows[-1]["timestamp"]) + timedelta(hours=1)
    )
    assert forecast["unit"] == "kWh"


def test_consumption_filter_uses_complete_source_hours():
    import csv
    from pathlib import Path
    import pytest

    client = TestClient(app)
    response = client.get("/consumption-data", params={
        "start": "2010-11-20", "end": "2010-11-22"
    })
    assert response.status_code == 200
    data = response.json()
    source = Path(__file__).parent / "data" / "processed" / "hourly_energy.csv"
    with source.open(encoding="utf-8", newline="") as stream:
        values = [
            float(row["energy_kwh"]) for row in csv.DictReader(stream)
            if "2010-11-20" <= row["datetime"][:10] <= "2010-11-22"
            and row["valid_minutes"] == "60" and row["energy_kwh"]
        ]
    assert data["count"] == len(values)
    assert data["mean_kwh"] == pytest.approx(sum(values) / len(values))
    assert data["max_kwh"] == pytest.approx(max(values))
    assert len(data["trend"]) == len(values)
    assert client.get("/consumption-data", params={
        "start": "2010-11-22", "end": "2010-11-20"
    }).status_code == 400
    empty = client.get("/consumption-data", params={
        "start": "2020-01-01", "end": "2020-01-02"
    }).json()
    assert empty["count"] == 0 and empty["mean_kwh"] is None


def test_model_importance_matches_saved_model():
    from app.main import model, feature_columns
    import pytest

    response = TestClient(app).get("/model-insights")
    assert response.status_code == 200
    data = response.json()
    assert data["importance_type"] == "gain"
    gains = dict(zip(feature_columns, model.booster_.feature_importance(importance_type="gain")))
    assert {item["name"] for item in data["features"]} == set(feature_columns)
    for item in data["features"]:
        assert item["gain"] == pytest.approx(gains[item["name"]])
