
import requests

values = [
    1.20, 1.15, 1.30, 1.25, 1.10, 1.05, 1.18, 1.22,
    1.28, 1.35, 1.40, 1.32, 1.25, 1.18, 1.12, 1.08,
    1.15, 1.20, 1.26, 1.30, 1.35, 1.28, 1.22, 1.18
] * 7

values = values[-168:]

payload = {
    "last_observation_timestamp": "2010-11-26T19:00:00",
    "recent_energy_kwh": values
}

print("Input count:", len(values))

response = requests.post(
    "http://127.0.0.1:8000/predict-from-history",
    json=payload
)

print("Status:", response.status_code)
print("Response:", response.text)
