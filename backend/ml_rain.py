import pandas as pd
import numpy as np
import os
import pickle
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

RAIN_HUMIDITY_THRESHOLD = 75.0

class RainPrediction:
    def __init__(self, db_engine):
        """
        Initialize rain prediction model.
        
        Args:
            db_engine: SQLAlchemy database engine for data retrieval.
        """
        self.db_engine = db_engine
        self.model_path = os.path.join("data", "rain_model.pkl")
        self.output_path = os.path.join("data", "rain_forecast.csv")
        self.model = None
        self._load_or_train_model()

    def _load_or_train_model(self):
        """Load model from file or train if not exists."""
        # For simplicity, we retrain the model each time.
        self.train_model()

    def train_model(self):
        """Trains a RandomForestClassifier model for rain prediction from the database."""
        logger.info("Training rain prediction model from database...")
        try:
            # Fetch data from MySQL
            query = "SELECT timestamp, temperature, humidity, pressure, rain FROM weather_data ORDER BY timestamp"
            df = pd.read_sql(query, self.db_engine, parse_dates=['timestamp'])
            
            if df.shape[0] < 10:
                logger.warning("Not enough data to train rain prediction model. Skipping.")
                return

            # Feature engineering
            df['pressure_change'] = df['pressure'].diff()
            df['humidity_change'] = df['humidity'].diff()
            df.dropna(inplace=True)

            features = ['temperature', 'humidity', 'pressure', 'pressure_change', 'humidity_change']
            target = 'rain'

            if target not in df.columns or df[target].isnull().all():
                logger.error(f"Target column '{target}' is missing or all null. Skipping training.")
                return
            
            # Keep model labels aligned with app rain detection rule.
            df[target] = (df['humidity'] > RAIN_HUMIDITY_THRESHOLD).astype(int)

            X = df[features]
            y = df[target]

            X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

            self.model = RandomForestClassifier(n_estimators=1000, random_state=32)
            self.model.fit(X_train, y_train)

            y_pred = self.model.predict(X_test)
            accuracy = accuracy_score(y_test, y_pred)
            logger.info(f"Model training complete. Accuracy: {accuracy:.2f}")

            with open(self.model_path, 'wb') as f:
                pickle.dump(self.model, f)
            logger.info(f"Rain prediction model saved to {self.model_path}")

        except Exception as e:
            logger.error(f"Error during model training: {e}")
            self.model = None


    def generate_prediction(self, days=7):
        """Generates and saves rain prediction for the next several days."""
        if self.model is None:
            logger.error("Model not available. Cannot generate prediction.")
            return

        logger.info("Generating rain prediction...")
        try:
            # Fetch data from MySQL database instead of CSV
            query = "SELECT timestamp, temperature, humidity, pressure, rain FROM weather_data ORDER BY timestamp DESC LIMIT 100"
            df = pd.read_sql(query, self.db_engine, parse_dates=['timestamp'])
            df = df.sort_values('timestamp').reset_index(drop=True)
            
            if len(df) < 2:
                logger.warning("Not enough data to generate a prediction.")
                return

            # Feature engineering for prediction
            df['pressure_change'] = df['pressure'].diff()
            df['humidity_change'] = df['humidity'].diff()
            df.dropna(inplace=True)

            # Prepare the latest data point for prediction
            latest_data = df.tail(1).copy()
            
            features = ['temperature', 'humidity', 'pressure', 'pressure_change', 'humidity_change']
            X_pred = latest_data[features]

            # Generate predictions for multiple days
            predictions = []
            for day in range(1, days + 1):
                # Predict probability
                probability = self.model.predict_proba(X_pred)[:, 1][0]
                
                # Add some variance for future days (uncertainty increases)
                variance = np.random.normal(0, day * 2)  # More uncertainty for distant days
                adjusted_prob = max(0, min(100, (probability * 100) + variance))
                
                predictions.append({
                    'day': day,
                    'rain_probability': round(adjusted_prob, 2)
                })
            
            prediction_df = pd.DataFrame(predictions)
            prediction_df.to_csv(self.output_path, index=False)
            logger.info(f"Rain prediction saved to {self.output_path}")
            
        except Exception as e:
            logger.error(f"Error generating prediction: {e}")

if __name__ == '__main__':
    # This allows running the script directly to train and generate forecast
    # Note: This requires database configuration to be available
    from sqlalchemy import create_engine
    import os

    DB_HOST = os.environ.get("DB_HOST", "localhost")
    DB_USER = os.environ.get("DB_USER", "root")
    DB_PASSWORD = os.environ.get("DB_PASSWORD", "")  # Set your password
    DB_NAME = os.environ.get("DB_NAME", "weather_dashboard")
    DB_PORT = int(os.environ.get("DB_PORT", 3306))

    db_connection_str = f'mysql+mysqlconnector://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}'
    engine = create_engine(db_connection_str)
    
    predictor = RainPrediction(db_engine=engine)
    predictor.generate_prediction()
