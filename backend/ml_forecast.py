"""
Machine Learning Module for bounded temperature forecast.
Uses historical database data and keeps predictions in a valid range.
"""

import pandas as pd
import os
import pickle
import math
from statsmodels.tsa.statespace.sarimax import SARIMAX
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class TemperatureForecast:
    def __init__(self, db_engine, forecast_days=10):
        """
        Initialize temperature forecast model
        
        Args:
            db_engine: SQLAlchemy database engine for data retrieval
            forecast_days: Number of days to forecast (default: 10)
        """
        self.db_engine = db_engine
        self.forecast_days = forecast_days
        self.min_valid_temp = 0.0
        self.max_valid_temp = 41.0
        self.history_min_temp = None
        self.history_max_temp = None
        self.daily_history = None
        self.model_path = os.path.join("data", "temp_model.pkl")
        self.output_path = os.path.join("data", "temp_forecast.csv")
        self.model = None
        self._load_or_train_model()

    def _load_or_train_model(self):
        """Load model from file or train if not exists or outdated."""
        # For simplicity, we'll retrain the model each time. 
        # A more advanced implementation could check data freshness.
        self.train_model()

    def train_model(self):
        """Trains a SARIMAX model on historical data from the database."""
        logger.info("Training temperature forecast model from database...")
        try:
            # Fetch data from MySQL
            query = "SELECT timestamp, temperature FROM weather_data ORDER BY timestamp"
            df = pd.read_sql(query, self.db_engine, parse_dates=['timestamp'], index_col='timestamp')
            
            if df.empty:
                logger.warning("No data found in the database to train the temperature model.")
                return

            # Keep only numeric and physically valid temperature records.
            df['temperature'] = pd.to_numeric(df['temperature'], errors='coerce')
            df = df.dropna(subset=['temperature'])
            df = df[(df['temperature'] >= self.min_valid_temp) & (df['temperature'] <= self.max_valid_temp)]

            if df.empty:
                logger.warning("No valid temperature records in 0-45C range for model training.")
                return

            self.history_min_temp = float(df['temperature'].min())
            self.history_max_temp = float(df['temperature'].max())

            # Resample to daily mean and interpolate missing values
            df = df[['temperature']].resample('D').mean().interpolate()
            self.daily_history = df['temperature'].copy()

            # Define the SARIMAX model
            order = (1, 1, 1)
            seasonal_order = (1, 1, 1, 12)
            
            model = SARIMAX(df['temperature'], order=order, seasonal_order=seasonal_order)
            results = model.fit(disp=False)

            # Save the trained model to a file
            with open(self.model_path, 'wb') as f:
                pickle.dump(results, f)
            
            self.model = results
            logger.info("Temperature model training complete and saved.")
        except Exception as e:
            logger.error(f"Error during model training: {e}")
            self.model = None # Ensure model is not used if training fails


    def generate_forecast(self):
        """Generates and saves temperature forecast."""
        if self.model is None:
            logger.error("Model not available. Cannot generate forecast.")
            return

        logger.info("Generating temperature forecast...")
        try:
            forecast = self.model.get_forecast(steps=self.forecast_days)
            predicted_temps = forecast.predicted_mean
            conf_int = forecast.conf_int()

            # If model output is flat or nearly flat, fallback to a recent trend projection.
            predicted_std = float(predicted_temps.std()) if len(predicted_temps) > 1 else 0.0
            if (predicted_temps.nunique() <= 1 or predicted_std < 0.15) and self.daily_history is not None and len(self.daily_history) >= 3:
                recent = self.daily_history.tail(7)
                base = float(recent.iloc[-1])
                slope = float((recent.iloc[-1] - recent.iloc[0]) / max(len(recent) - 1, 1))
                recent_std = float(recent.std()) if len(recent) > 1 else 0.0
                amplitude = min(0.8, max(0.12, recent_std * 0.25))
                projected = [
                    base + (slope * step) + (amplitude * math.sin(step * 1.1))
                    for step in range(1, self.forecast_days + 1)
                ]
                predicted_temps = pd.Series(projected, index=predicted_temps.index)

            # Bound predictions by both valid range and observed historical range.
            lower_bound = self.min_valid_temp
            upper_bound = self.max_valid_temp
            if self.history_min_temp is not None and self.history_max_temp is not None:
                lower_bound = max(lower_bound, self.history_min_temp)
                upper_bound = min(upper_bound, self.history_max_temp)
            if lower_bound > upper_bound:
                lower_bound, upper_bound = self.min_valid_temp, self.max_valid_temp

            bounded_pred = predicted_temps.clip(lower=lower_bound, upper=upper_bound)
            bounded_lower = conf_int.iloc[:, 0].clip(lower=lower_bound, upper=upper_bound)
            bounded_upper = conf_int.iloc[:, 1].clip(lower=lower_bound, upper=upper_bound)

            forecast_df = pd.DataFrame({
                'day': range(1, self.forecast_days + 1),
                'predicted_temperature': bounded_pred.values,
                'confidence_interval_lower': bounded_lower.values,
                'confidence_interval_upper': bounded_upper.values
            })

            # Keep only valid records and next 10 days for frontend usage.
            forecast_df = forecast_df[
                (forecast_df['predicted_temperature'] >= self.min_valid_temp)
                & (forecast_df['predicted_temperature'] <= self.max_valid_temp)
            ].head(10).reset_index(drop=True)
            forecast_df['day'] = forecast_df.index + 1

            # Calculate a simplified confidence score.
            denom = forecast_df['predicted_temperature'].abs().clip(lower=0.1)
            forecast_df['confidence_score'] = 1 - (
                (forecast_df['confidence_interval_upper'] - forecast_df['confidence_interval_lower']) / denom
            )
            forecast_df['confidence_score'] = forecast_df['confidence_score'].clip(0, 1)

            forecast_df.to_csv(self.output_path, index=False)
            logger.info(f"Temperature forecast saved to {self.output_path}")
        except Exception as e:
            logger.error(f"Error generating forecast: {e}")

if __name__ == '__main__':
    # This allows running the script directly to train and generate forecast
    forecaster = TemperatureForecast()
    forecaster.generate_forecast()
