\# Smart Energy Forecasting API



A machine learning-powered REST API that predicts hourly household energy consumption using historical electricity usage data.



\## Project Overview



This project uses a LightGBM regression model to forecast the next hour's household energy consumption from the previous 168 consecutive hourly readings.



The model was trained using the UCI Individual Household Electric Power Consumption dataset.



\*\*Project type:\*\* Time Series Forecasting · Machine Learning · REST API



\*\*Model:\*\* LightGBM Regressor



\*\*API Framework:\*\* FastAPI



\## Model Performance



Final evaluation on the chronological holdout test set:



| Metric | Result |

|---|---:|

| MAE | 0.3206 |

| RMSE | 0.4642 |

| R² | 0.5693 |



The model was selected based on validation performance before final test evaluation.



\### Validation Model Comparison



| Model | MAE | RMSE | R² |

|---|---:|---:|---:|

| Persistence Baseline | 0.4659 | 0.6929 | 0.3943 |

| Linear Regression | 0.4206 | 0.5867 | 0.5658 |

| Random Forest | 0.3772 | 0.5443 | 0.6263 |

| XGBoost | 0.3747 | 0.5397 | 0.6326 |

| LightGBM | 0.3745 | 0.5380 | 0.6348 |



\## Dataset



\*\*Source:\*\* \[UCI Individual Household Electric Power Consumption](https://archive.ics.uci.edu/dataset/235/individual+household+electric+power+consumption)



\- Approximately 2.07 million minute-level observations.

\- Observation period: December 2006 – November 2010.

\- One household's electricity consumption.

\- Target variable: hourly mean of `Global\_active\_power`.



The hourly aggregation produces a consumption value numerically equivalent to kWh consumed during that hour.



\## Feature Engineering



The model uses 19 input features:



\- Calendar features: hour, day, day of week, month, weekend indicator.

\- Cyclical time features: hour and month sine/cosine.

\- Lag features: 1, 2, 3, 24, 48 and 168 hours.

\- Rolling statistics: 24-hour and 168-hour rolling mean and standard deviation.



Rolling features are shifted by one hour to prevent target leakage.



\## API Features



| Method | Endpoint | Description |

|---|---|---|

| GET | `/` | API home |

| GET | `/health` | Health check |

| POST | `/predict` | Prediction from engineered features |

| POST | `/predict-from-history` | Prediction from 168 historical readings |



Interactive API documentation is available at `/docs`.



\## Installation



\### 1. Clone the repository



```bash

git clone https://github.com/YOUR\_USERNAME/smart-energy-ai.git

cd smart-energy-ai

```



\### 2. Create and activate environment



```bash

conda create -n energy-api python=3.10 -y

conda activate energy-api

```



\### 3. Install dependencies



For API usage:



```bash

pip install -r requirements.txt

```



For development and testing:



```bash

pip install -r requirements-dev.txt

```



\### 4. Start the API



```bash

uvicorn app.main:app --reload

```



Open:



\- API: http://127.0.0.1:8000

\- Swagger documentation: http://127.0.0.1:8000/docs



\## Example: Forecast from Historical Readings



Request:



```json

{

&#x20; "last\_observation\_timestamp": "2010-11-26T20:00:00",

&#x20; "recent\_energy\_kwh": \[

&#x20;   1.5,

&#x20;   1.6

&#x20; ]

}

```



\*\*Note:\*\* The example above is abbreviated. The endpoint requires exactly 168 hourly readings.



Example response:



```json

{

&#x20; "forecast\_for": "2010-11-26T21:00:00",

&#x20; "predicted\_energy\_kwh": 1.3593,

&#x20; "unit": "kWh",

&#x20; "model": "LightGBM",

&#x20; "input\_hours": 168

}

```



\## Testing



Run automated API tests:



```bash

pytest -v test\_api.py

```



Current test coverage includes:



\- Health endpoint.

\- Valid historical prediction.

\- Invalid history length.

\- Negative energy values.

\- Non-hour-aligned timestamps.

\- Timezone-aware timestamps.



Latest result: \*\*6 tests passed.\*\*



\## Project Structure



```text

smart-energy-ai/

├── app/

│   └── main.py

├── models/

│   ├── lightgbm\_energy\_model.pkl

│   └── feature\_columns.json

├── data/

│   └── processed/

│       └── hourly\_energy.csv

├── test\_api.py

├── test\_history.py

├── test\_real\_history.py

├── requirements.txt

├── requirements-dev.txt

└── README.md

```



\## Forecasting Methodology



This project uses chronological training, validation and test splits (70/15/15).



It performs rolling one-step-ahead forecasting: each prediction uses the preceding 168 observed hourly readings. Validation and test features use actual past observations.



The reported test metrics evaluate the final LightGBM model on the held-out chronological test period.



\## Limitations



\- The dataset represents a single household, not an entire city or national power grid.

\- Performance may differ on other households and consumption patterns.

\- Forecasting depends on receiving 168 consecutive valid hourly observations.

\- The API currently provides one-hour-ahead predictions, not long-term multi-step forecasts.



\## Future Improvements



\- Automated data ingestion and validation.

\- Model monitoring and prediction logging.

\- Docker-based deployment.

\- Cloud deployment.

\- Forecast visualization dashboard.

\- Scheduled model retraining.



\## License



Dataset usage is subject to the terms provided by the UCI Machine Learning Repository. Add a project license before distributing this repository.



