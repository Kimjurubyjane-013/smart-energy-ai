\# Smart Energy Forecasting API



A machine learning-powered REST API that predicts hourly household energy consumption using historical electricity usage data.



\## Project Overview



This project uses a LightGBM regression model to forecast the next hour's household energy consumption from the previous 168 consecutive hourly readings.



The model was trained using the UCI Individual Household Electric Power Consumption dataset.



\*\*Project type:\*\* Time Series Forecasting · Machine Learning · REST API



\*\*Model:\*\* LightGBM Regressor



\*\*API Framework:\*\* FastAPI



## Model performance

An independent audit reproduced the saved LightGBM model's metrics from the
bundled hourly CSV using the reconstructed chronological split described below.
The numerical results agree with the previously documented values at four
decimal places.

| Test metric | Independently calculated | Previously documented |
|---|---:|---:|
| MAE (kWh) | 0.3205809554 | 0.3206 |
| RMSE (kWh) | 0.4642010179 | 0.4642 |
| R-squared (R^2) | 0.5692648198 | 0.5693 |

The reconstructed validation results for LightGBM are MAE 0.3745 kWh,
RMSE 0.5380 kWh and R-squared 0.6348. R-squared is a coefficient of
determination, not an accuracy percentage.

These results establish numerical reproducibility under the assumptions below.
They do not establish the complete provenance of the original experiment.

### Validation model comparison

The table preserves the previously documented comparison. The independent
audit reproduced the LightGBM and persistence validation metrics only.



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

git clone https://github.com/Kimjurubyjane-013/smart-energy-ai.git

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



## Forecasting methodology and audit provenance

The evaluation is rolling one-hour-ahead forecasting. For each target hour,
the model uses the preceding 168 observed hourly readings. Later validation
and test predictions may therefore use earlier actual observations from those
periods. Predictions are not recursively fed back into the model.

The audit reconstructed features from the saved CSV and the API's 19 feature
definitions. Calendar features refer to the target hour. Lags use the original
hourly grid, and rolling means and sample standard deviations use the preceding
24 or 168 hours, shifted by one hour. Rows lacking a target or complete
features were excluded. Recorded partial hours were retained when nonmissing.
No missing readings were imputed.

The reconstructed split applies 70% and 85% floor boundaries to the 31,623
feature-ready rows in chronological order. Date ranges are inclusive and may
contain gaps from excluded rows.

| Split | Rows | First target hour | Last target hour |
|---|---:|---|---|
| Training | 22,136 | 2006-12-23 18:00 | 2009-09-17 04:00 |
| Validation | 4,743 | 2009-09-17 05:00 | 2010-04-20 11:00 |
| Test | 4,744 | 2010-04-20 12:00 | 2010-11-26 20:00 |

The reconstructed test split includes six targets with fewer than 60 valid
minutes. Their inclusion follows the nonmissing-value rule used in this audit.
The original handling of partially observed hours is unknown, including how
they were treated in historical feature windows.

### Provenance limitations

The original split indices, evaluation scripts, saved test predictions and
`results/evaluation_report.json` are missing from the available repository.
The saved model's tree training count matches the reconstructed training count,
and the validation and test metrics match the documented rounded results.
These checks do not prove exact original split membership.

The earlier documentation states that model selection used validation
performance. Without original training and tuning records, complete test-set
isolation cannot be independently established. Numerical reproduction and
experimental provenance are separate findings.

The evaluation concerns one household. It does not establish performance for
other households or national electricity grids.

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



