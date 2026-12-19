
import pandas as pd
import requests

df = pd.read_csv(
    "data/processed/hourly_energy.csv",
    parse_dates=["datetime"]
)

df = df.sort_values("datetime").reset_index(drop=True)

# Keep only valid hourly readings
valid = df.dropna(subset=["energy_kwh"]).copy()

# Split into continuous hourly segments
valid["time_gap"] = valid["datetime"].diff()
valid["segment"] = (
    valid["time_gap"] != pd.Timedelta(hours=1)
).cumsum()

segments = [
    group
    for _, group in valid.groupby("segment")
    if len(group) >= 168
]

if not segments:
    raise ValueError("No continuous 168-hour history found.")

# Select the latest continuous segment
history = segments[-1].tail(168).copy()

assert len(history) == 168
assert history["energy_kwh"].notna().all()
assert (
    history["datetime"].diff().dropna()
    == pd.Timedelta(hours=1)
).all()

payload = {
    "last_observation_timestamp": (
        history["datetime"].iloc[-1].isoformat()
    ),
    "recent_energy_kwh": (
        history["energy_kwh"].astype(float).tolist()
    )
}

print("Total dataset rows:", len(df))
print("Missing readings:", df["energy_kwh"].isna().sum())
print("Selected history:", len(history))
print("History starts:", history["datetime"].iloc[0])
print("Last observation:", payload["last_observation_timestamp"])

response = requests.post(
    "http://127.0.0.1:8000/predict-from-history",
    json=payload
)

print("\nStatus:", response.status_code)
print("Response:", response.text)
