"""
Weather IoT Dashboard - Enhanced Backend API
Features: Real-time data, ML forecasts, WebSocket, Alerts, Data Export, Health Monitoring
"""

from flask import Flask, jsonify, request, Response
from flask_cors import CORS
from flask_socketio import SocketIO, emit
import pandas as pd
import numpy as np
import os
import threading
import time
import csv
import io
from datetime import datetime, timedelta
from dotenv import load_dotenv
from sensor_validation import SensorValidator
from ml_forecast import TemperatureForecast
from ml_rain import RainPrediction
from sqlalchemy import create_engine, text
import logging
import json

# Load environment variables from .env file
load_dotenv()

# --- Initialization ---
app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='eventlet')

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# --- Database Configuration (from environment variables) ---
DB_HOST = os.environ.get("DB_HOST", "localhost")
DB_USER = os.environ.get("DB_USER", "root")
DB_PASSWORD = os.environ.get("DB_PASSWORD", "")  # Set via .env file
DB_NAME = os.environ.get("DB_NAME", "weather_dashboard")
DB_PORT = int(os.environ.get("DB_PORT", 3306))
BLYNK_TOKEN = os.environ.get("BLYNK_TOKEN", "AL6M9IRtUywaW0JDvbRTzUPoLspP1cRG")

# Create SQLAlchemy engine for database connection
db_connection_str = f'mysql+mysqlconnector://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}'
engine = create_engine(db_connection_str, pool_recycle=3600, pool_pre_ping=True)

# Shared lock for thread-safe operations
file_lock = threading.Lock()

# Initialize sensor validator
validator = SensorValidator(BLYNK_TOKEN)

# Alert threshold configuration
ALERT_THRESHOLDS = {
    'temperature_high': float(os.environ.get('ALERT_TEMP_HIGH', 35)),
    'temperature_low': float(os.environ.get('ALERT_TEMP_LOW', 5)),
    'humidity_high': float(os.environ.get('ALERT_HUMIDITY_HIGH', 90)),
    'humidity_low': float(os.environ.get('ALERT_HUMIDITY_LOW', 20)),
    'rain_humidity': float(os.environ.get('ALERT_RAIN_HUMIDITY', 75)),
    'pressure_low': float(os.environ.get('ALERT_PRESSURE_LOW', 98000)),
    'pressure_high': float(os.environ.get('ALERT_PRESSURE_HIGH', 104000)),
}

# Sensor health tracking
sensor_health = {
    'last_successful_read': None,
    'consecutive_failures': 0,
    'total_reads': 0,
    'successful_reads': 0,
    'status': 'unknown'
}

# Active alerts storage
active_alerts = []


def _to_float(value, field_name):
    """Convert incoming value to float and raise a clear error if invalid."""
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        raise ValueError(f"Invalid '{field_name}' value: expected numeric input")


def _to_rain_flag(value):
    """Normalize incoming rain value to 0 or 1."""
    if value is None:
        return None

    if isinstance(value, bool):
        return 1.0 if value else 0.0

    if isinstance(value, (int, float)):
        return 1.0 if float(value) >= 0.5 else 0.0

    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {'1', 'true', 'yes', 'rain'}:
            return 1.0
        if normalized in {'0', 'false', 'no', 'dry'}:
            return 0.0

    raise ValueError("Invalid 'rain' value: expected 0/1, true/false, yes/no")


# --- Database Operations ---
def init_db():
    """Initialize database and create tables if they don't exist."""
    try:
        with engine.connect() as connection:
            # Main weather data table
            connection.execute(text("""
                CREATE TABLE IF NOT EXISTS weather_data (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    timestamp DATETIME,
                    temperature FLOAT,
                    humidity FLOAT,
                    pressure FLOAT,
                    rain FLOAT,
                    INDEX idx_timestamp (timestamp)
                );
            """))
            
            # Alerts history table
            connection.execute(text("""
                CREATE TABLE IF NOT EXISTS alerts_history (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    timestamp DATETIME,
                    alert_type VARCHAR(50),
                    severity VARCHAR(20),
                    message TEXT,
                    value FLOAT,
                    threshold FLOAT,
                    acknowledged BOOLEAN DEFAULT FALSE,
                    INDEX idx_timestamp (timestamp)
                );
            """))
            
            # Sensor health log table
            connection.execute(text("""
                CREATE TABLE IF NOT EXISTS sensor_health_log (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    timestamp DATETIME,
                    status VARCHAR(20),
                    response_time_ms INT,
                    error_message TEXT,
                    INDEX idx_timestamp (timestamp)
                );
            """))
            
            connection.commit()
        logger.info("Database tables initialized successfully.")
    except Exception as e:
        logger.error(f"Fatal error: Could not initialize database: {e}")
        raise


def insert_sensor_data(data):
    """Insert a new row of sensor data into the database."""
    global sensor_health
    
    if data is None or any(v is None for k, v in data.items() if k != 'timestamp'):
        logger.warning("Skipping insertion of null sensor data.")
        sensor_health['consecutive_failures'] += 1
        sensor_health['total_reads'] += 1
        update_sensor_health_status()
        return False
    
    try:
        df = pd.DataFrame([data])
        df['timestamp'] = pd.to_datetime(df['timestamp'])
        
        with file_lock:
            df.to_sql('weather_data', con=engine, if_exists='append', index=False)
        
        logger.info(f"Appended data to database: {data}")
        
        # Update sensor health
        sensor_health['last_successful_read'] = datetime.now().isoformat()
        sensor_health['consecutive_failures'] = 0
        sensor_health['total_reads'] += 1
        sensor_health['successful_reads'] += 1
        update_sensor_health_status()
        
        # Check for alerts
        check_and_trigger_alerts(data)
        
        # Emit real-time update via WebSocket
        socketio.emit('live_update', data, namespace='/')
        
        return True
    except Exception as e:
        logger.error(f"Error appending to database: {e}")
        return False


def update_sensor_health_status():
    """Update sensor health status based on metrics."""
    global sensor_health
    
    if sensor_health['total_reads'] == 0:
        sensor_health['status'] = 'unknown'
    elif sensor_health['consecutive_failures'] >= 5:
        sensor_health['status'] = 'critical'
    elif sensor_health['consecutive_failures'] >= 3:
        sensor_health['status'] = 'warning'
    elif sensor_health['successful_reads'] / max(sensor_health['total_reads'], 1) > 0.95:
        sensor_health['status'] = 'healthy'
    else:
        sensor_health['status'] = 'degraded'


def check_and_trigger_alerts(data):
    """Check sensor data against thresholds and trigger alerts."""
    global active_alerts
    
    new_alerts = []
    
    # Temperature alerts
    if data.get('temperature') is not None:
        temp = data['temperature']
        if temp >= ALERT_THRESHOLDS['temperature_high']:
            new_alerts.append({
                'type': 'HIGH_TEMPERATURE',
                'severity': 'warning',
                'message': f"High temperature detected: {temp}°C",
                'value': temp,
                'threshold': ALERT_THRESHOLDS['temperature_high']
            })
        elif temp <= ALERT_THRESHOLDS['temperature_low']:
            new_alerts.append({
                'type': 'LOW_TEMPERATURE',
                'severity': 'warning',
                'message': f"Low temperature detected: {temp}°C",
                'value': temp,
                'threshold': ALERT_THRESHOLDS['temperature_low']
            })
    
    # Humidity alerts
    if data.get('humidity') is not None:
        humidity = data['humidity']
        if humidity >= ALERT_THRESHOLDS['humidity_high']:
            new_alerts.append({
                'type': 'HIGH_HUMIDITY',
                'severity': 'warning',
                'message': f"High humidity detected: {humidity}%",
                'value': humidity,
                'threshold': ALERT_THRESHOLDS['humidity_high']
            })
        elif humidity <= ALERT_THRESHOLDS['humidity_low']:
            new_alerts.append({
                'type': 'LOW_HUMIDITY',
                'severity': 'warning',
                'message': f"Low humidity detected: {humidity}%",
                'value': humidity,
                'threshold': ALERT_THRESHOLDS['humidity_low']
            })
    
    # Pressure alerts
    if data.get('pressure') is not None:
        pressure = data['pressure']
        if pressure <= ALERT_THRESHOLDS['pressure_low']:
            new_alerts.append({
                'type': 'LOW_PRESSURE',
                'severity': 'critical',
                'message': f"Low pressure detected: {pressure/100:.1f} hPa - Possible storm approaching",
                'value': pressure,
                'threshold': ALERT_THRESHOLDS['pressure_low']
            })
        elif pressure >= ALERT_THRESHOLDS['pressure_high']:
            new_alerts.append({
                'type': 'HIGH_PRESSURE',
                'severity': 'info',
                'message': f"High pressure detected: {pressure/100:.1f} hPa",
                'value': pressure,
                'threshold': ALERT_THRESHOLDS['pressure_high']
            })
    
    # Rain alert from humidity threshold
    humidity_for_rain = data.get('humidity')
    if humidity_for_rain is not None and humidity_for_rain > ALERT_THRESHOLDS['rain_humidity']:
        new_alerts.append({
            'type': 'RAIN_DETECTED',
            'severity': 'info',
            'message': f"Rain detected (humidity above {ALERT_THRESHOLDS['rain_humidity']}%): {humidity_for_rain}%",
            'value': humidity_for_rain,
            'threshold': ALERT_THRESHOLDS['rain_humidity']
        })
    
    # Store alerts and emit via WebSocket
    for alert in new_alerts:
        alert['timestamp'] = datetime.now().isoformat()
        active_alerts.append(alert)
        
        # Store in database
        try:
            with engine.connect() as connection:
                connection.execute(text("""
                    INSERT INTO alerts_history (timestamp, alert_type, severity, message, value, threshold)
                    VALUES (:timestamp, :alert_type, :severity, :message, :value, :threshold)
                """), {
                    'timestamp': datetime.now(),
                    'alert_type': alert['type'],
                    'severity': alert['severity'],
                    'message': alert['message'],
                    'value': alert['value'],
                    'threshold': alert['threshold']
                })
                connection.commit()
        except Exception as e:
            logger.error(f"Error storing alert: {e}")
        
        # Emit alert via WebSocket
        socketio.emit('alert', alert, namespace='/')
    
    # Keep only last 100 alerts in memory
    active_alerts = active_alerts[-100:]


# --- API Endpoints ---
@app.route("/api/live")
def live():
    """Fetch and return live sensor data from Blynk."""
    try:
        blynk_fetcher = validator.blynk_fetcher
        live_data = blynk_fetcher.get_all_sensor_data()
        
        if live_data and all(v is not None for k, v in live_data.items() if k != 'timestamp'):
            return jsonify(live_data)
        else:
            logger.warning("Could not fetch complete live data from Blynk.")
            return jsonify({
                "error": "Live data not available",
                "message": "Could not retrieve complete sensor readings from the device."
            }), 404
            
    except Exception as e:
        logger.error(f"Error in /api/live: {e}")
        return jsonify({"error": "An internal server error occurred while fetching live data."}), 500


@app.route("/api/ingest", methods=['POST'])
def ingest_sensor_data_api():
    """Accept direct sensor payloads from ESP8266 and store them in MySQL."""
    try:
        payload = request.get_json(silent=True)
        if not payload:
            return jsonify({"error": "Invalid JSON payload"}), 400

        required_fields = ['temperature', 'humidity', 'pressure', 'rain']
        missing = [f for f in required_fields if f not in payload]
        if missing:
            return jsonify({"error": f"Missing required fields: {', '.join(missing)}"}), 400

        ingest_api_key = os.environ.get('INGEST_API_KEY', '').strip()
        if ingest_api_key:
            provided = request.headers.get('X-API-Key', '').strip()
            if provided != ingest_api_key:
                return jsonify({"error": "Unauthorized: invalid API key"}), 401

        timestamp_input = payload.get('timestamp')
        if timestamp_input:
            try:
                timestamp_value = pd.to_datetime(timestamp_input).to_pydatetime()
            except Exception:
                return jsonify({"error": "Invalid 'timestamp' format"}), 400
        else:
            timestamp_value = datetime.now()

        normalized_data = {
            'timestamp': timestamp_value,
            'temperature': _to_float(payload.get('temperature'), 'temperature'),
            'humidity': _to_float(payload.get('humidity'), 'humidity'),
            'pressure': _to_float(payload.get('pressure'), 'pressure'),
            'rain': _to_rain_flag(payload.get('rain')),
        }

        inserted = insert_sensor_data(normalized_data)
        if not inserted:
            return jsonify({"error": "Failed to store sensor data"}), 500

        return jsonify({
            "status": "ok",
            "message": "Sensor data stored",
            "data": {
                "timestamp": normalized_data['timestamp'].isoformat(),
                "temperature": normalized_data['temperature'],
                "humidity": normalized_data['humidity'],
                "pressure": normalized_data['pressure'],
                "rain": normalized_data['rain'],
            }
        }), 201

    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        logger.error(f"Error in /api/ingest: {e}")
        return jsonify({"error": "An internal server error occurred while ingesting data."}), 500


@app.route("/api/history")
def history():
    """Return all historical weather data from the database."""
    try:
        limit = request.args.get('limit', 1000, type=int)
        query = f"SELECT * FROM weather_data ORDER BY timestamp DESC LIMIT {min(limit, 10000)}"
        df = pd.read_sql(query, engine)
        return df.to_json(orient="records", date_format='iso')
    except Exception as e:
        logger.error(f"Error in /api/history: {e}")
        return jsonify({"error": "Could not retrieve historical data."}), 500


@app.route("/api/date")
def by_date():
    """Filter history by a specific date."""
    date_str = request.args.get("date")
    if not date_str:
        return jsonify({"error": "The 'date' parameter is required in YYYY-MM-DD format."}), 400
        
    try:
        query = "SELECT * FROM weather_data WHERE DATE(timestamp) = %(date)s ORDER BY timestamp"
        df = pd.read_sql(query, engine, params={"date": date_str})
        
        if df.empty:
            return jsonify({"message": "No data found for the specified date."}), 404
        return df.to_json(orient="records", date_format='iso')
        
    except Exception as e:
        logger.error(f"Error in /api/date for date '{date_str}': {e}")
        return jsonify({"error": "An error occurred while fetching data for the specified date."}), 500


@app.route("/api/date-range")
def by_date_range():
    """Filter history by date range."""
    start_date = request.args.get("start")
    end_date = request.args.get("end")
    
    if not start_date or not end_date:
        return jsonify({"error": "Both 'start' and 'end' parameters are required in YYYY-MM-DD format."}), 400
    
    try:
        query = """
            SELECT * FROM weather_data 
            WHERE DATE(timestamp) BETWEEN %(start)s AND %(end)s 
            ORDER BY timestamp
        """
        df = pd.read_sql(query, engine, params={"start": start_date, "end": end_date})
        
        if df.empty:
            return jsonify({"message": "No data found for the specified date range."}), 404
        return df.to_json(orient="records", date_format='iso')
        
    except Exception as e:
        logger.error(f"Error in /api/date-range: {e}")
        return jsonify({"error": "An error occurred while fetching data."}), 500


@app.route("/api/temp-forecast")
def temp_forecast_api():
    """Return the temperature forecast from the generated CSV."""
    try:
        df = pd.read_csv(os.path.join("data", "temp_forecast.csv"))
        df['predicted_temperature'] = pd.to_numeric(df.get('predicted_temperature'), errors='coerce')
        df = df.dropna(subset=['predicted_temperature'])
        df = df[(df['predicted_temperature'] >= 0) & (df['predicted_temperature'] <= 41)]
        if 'day' in df.columns:
            df['day'] = pd.to_numeric(df['day'], errors='coerce')
            df = df.sort_values('day')
        df = df.head(10).reset_index(drop=True)
        if 'day' in df.columns:
            df['day'] = df.index + 1
        return df.to_json(orient="records")
    except FileNotFoundError:
        return jsonify({"error": "Temperature forecast data not found. It may not have been generated yet."}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/rain-prediction")
def rain_prediction_api():
    """Return the rain prediction from the generated CSV."""
    try:
        df = pd.read_csv(os.path.join("data", "rain_forecast.csv"))
        return df.to_json(orient="records")
    except FileNotFoundError:
        return jsonify({"error": "Rain prediction data not found. It may not have been generated yet."}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/validate")
def validate_sensors_api():
    """Validate sensor readings and return an accuracy report."""
    try:
        report = validator.get_validation_report()
        return jsonify(report)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/confusion-matrix")
def confusion_matrix_api():
    """Generate and return confusion matrix for rain sensor validation."""
    try:
        # Fetch historical rain data from database
        query = """
            SELECT timestamp, rain FROM weather_data 
            WHERE rain IS NOT NULL 
            ORDER BY timestamp DESC LIMIT 100
        """
        df = pd.read_sql(query, engine, parse_dates=['timestamp'])
        
        if len(df) < 10:
            return jsonify({
                "error": "Not enough data for confusion matrix analysis",
                "samples_needed": 10,
                "current_samples": len(df)
            }), 404
        
        # For sensor validation, we compare consecutive readings
        # Actual = current reading, Predicted = what we expected based on pattern
        rain_values = df['rain'].values
        
        # Simple validation: check if readings are consistent (0 or 1)
        actual = []
        predicted = []
        
        for i in range(1, len(rain_values)):
            actual.append(int(rain_values[i]))
            # Simple prediction: assume same as previous (persistence model)
            predicted.append(int(rain_values[i-1]))
        
        if len(actual) > 0:
            from sklearn.metrics import confusion_matrix, accuracy_score
            cm = confusion_matrix(actual, predicted, labels=[0, 1])
            
            # Handle edge cases where one class might be missing
            tn = int(cm[0][0]) if cm.shape[0] > 0 and cm.shape[1] > 0 else 0
            fp = int(cm[0][1]) if cm.shape[0] > 0 and cm.shape[1] > 1 else 0
            fn = int(cm[1][0]) if cm.shape[0] > 1 and cm.shape[1] > 0 else 0
            tp = int(cm[1][1]) if cm.shape[0] > 1 and cm.shape[1] > 1 else 0
            
            return jsonify({
                'confusion_matrix': cm.tolist(),
                'labels': ['No Rain (0)', 'Rain (1)'],
                'accuracy': round(accuracy_score(actual, predicted) * 100, 2),
                'total_samples': len(actual),
                'interpretation': {
                    'true_negative': tn,
                    'false_positive': fp,
                    'false_negative': fn,
                    'true_positive': tp
                },
                'description': {
                    'true_negative': 'Correctly predicted no rain',
                    'false_positive': 'Incorrectly predicted rain when there was none',
                    'false_negative': 'Missed rain that actually occurred',
                    'true_positive': 'Correctly predicted rain'
                }
            })
        
        return jsonify({"error": "Could not generate confusion matrix"}), 500
        
    except Exception as e:
        logger.error(f"Error generating confusion matrix: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/api/short-term-prediction")
def short_term_prediction():
    """Predict weather conditions for the next 2 hours based on recent trends."""
    try:
        query = "SELECT * FROM weather_data ORDER BY timestamp DESC LIMIT 10"
        df = pd.read_sql(query, engine, parse_dates=['timestamp'])

        if len(df) < 2:
            return jsonify({"error": "Not enough historical data to make a prediction."}), 404

        df = df.sort_values(by='timestamp').reset_index(drop=True)
        time_delta_hours = (df['timestamp'].iloc[-1] - df['timestamp'].iloc[0]).total_seconds() / 3600.0
        
        if time_delta_hours == 0:
            temp_trend = 0
            humid_trend = 0
            temp_trend_label = 'stable'
            humidity_trend_label = 'stable'
        else:
            temp_trend = (df['temperature'].iloc[-1] - df['temperature'].iloc[0]) / time_delta_hours
            humid_trend = (df['humidity'].iloc[-1] - df['humidity'].iloc[0]) / time_delta_hours
            
            # Determine trend labels
            if temp_trend > 0.5:
                temp_trend_label = 'rising'
            elif temp_trend < -0.5:
                temp_trend_label = 'falling'
            else:
                temp_trend_label = 'stable'
            
            if humid_trend > 1:
                humidity_trend_label = 'rising'
            elif humid_trend < -1:
                humidity_trend_label = 'falling'
            else:
                humidity_trend_label = 'stable'

        latest = df.iloc[-1]
        predicted_temp = latest['temperature'] + (temp_trend * 2)
        predicted_humidity = max(0, min(100, latest['humidity'] + (humid_trend * 2)))
        
        # Rain detection follows humidity-only rule.
        if latest['humidity'] > ALERT_THRESHOLDS['rain_humidity']:
            rain_chance = "High"
            rain_status = "Rain Detected"
        else:
            rain_chance = "Low"
            rain_status = "Rain is Low"

        return jsonify({
            "predicted_temperature": round(predicted_temp, 2),
            "predicted_humidity": round(predicted_humidity, 2),
            "rain_chance": rain_chance,
            "rain_status": rain_status,
            "next_hours": 2,
            "temp_trend": temp_trend_label,
            "humidity_trend": humidity_trend_label,
            "current_conditions": {
                "temperature": latest['temperature'],
                "humidity": latest['humidity'],
                "pressure": latest.get('pressure'),
                "rain": latest.get('rain')
            }
        })

    except Exception as e:
        logger.error(f"Error in /api/short-term-prediction: {e}")
        return jsonify({"error": "An error occurred while generating the short-term prediction."}), 500


# --- Weather Alerts API ---
@app.route("/api/alerts")
def get_alerts():
    """Get current active alerts."""
    return jsonify({
        "active_alerts": active_alerts[-50:],  # Last 50 alerts
        "total_count": len(active_alerts),
        "thresholds": ALERT_THRESHOLDS
    })


@app.route("/api/alerts/history")
def get_alerts_history():
    """Get historical alerts from database."""
    try:
        days = request.args.get('days', 7, type=int)
        query = """
            SELECT * FROM alerts_history 
            WHERE timestamp >= DATE_SUB(NOW(), INTERVAL %(days)s DAY)
            ORDER BY timestamp DESC
        """
        df = pd.read_sql(query, engine, params={"days": days})
        return df.to_json(orient="records", date_format='iso')
    except Exception as e:
        logger.error(f"Error fetching alerts history: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/api/alerts/thresholds", methods=['GET', 'POST'])
def alert_thresholds():
    """Get or update alert thresholds."""
    global ALERT_THRESHOLDS
    
    if request.method == 'POST':
        try:
            new_thresholds = request.get_json()
            for key, value in new_thresholds.items():
                if key in ALERT_THRESHOLDS:
                    ALERT_THRESHOLDS[key] = float(value)
            return jsonify({"message": "Thresholds updated", "thresholds": ALERT_THRESHOLDS})
        except Exception as e:
            return jsonify({"error": str(e)}), 400
    
    return jsonify(ALERT_THRESHOLDS)


# --- Data Export API ---
@app.route("/api/export/csv")
def export_csv():
    """Export weather data as CSV file."""
    try:
        start_date = request.args.get('start')
        end_date = request.args.get('end')
        
        if start_date and end_date:
            query = """
                SELECT * FROM weather_data 
                WHERE DATE(timestamp) BETWEEN %(start)s AND %(end)s 
                ORDER BY timestamp
            """
            df = pd.read_sql(query, engine, params={"start": start_date, "end": end_date})
        else:
            query = "SELECT * FROM weather_data ORDER BY timestamp DESC LIMIT 10000"
            df = pd.read_sql(query, engine)
        
        # Convert to CSV
        output = io.StringIO()
        df.to_csv(output, index=False)
        output.seek(0)
        
        return Response(
            output.getvalue(),
            mimetype='text/csv',
            headers={'Content-Disposition': f'attachment; filename=weather_data_{datetime.now().strftime("%Y%m%d_%H%M%S")}.csv'}
        )
    except Exception as e:
        logger.error(f"Error exporting CSV: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/api/export/json")
def export_json():
    """Export weather data as JSON file."""
    try:
        start_date = request.args.get('start')
        end_date = request.args.get('end')
        
        if start_date and end_date:
            query = """
                SELECT * FROM weather_data 
                WHERE DATE(timestamp) BETWEEN %(start)s AND %(end)s 
                ORDER BY timestamp
            """
            df = pd.read_sql(query, engine, params={"start": start_date, "end": end_date})
        else:
            query = "SELECT * FROM weather_data ORDER BY timestamp DESC LIMIT 10000"
            df = pd.read_sql(query, engine)
        
        return Response(
            df.to_json(orient="records", date_format='iso', indent=2),
            mimetype='application/json',
            headers={'Content-Disposition': f'attachment; filename=weather_data_{datetime.now().strftime("%Y%m%d_%H%M%S")}.json'}
        )
    except Exception as e:
        logger.error(f"Error exporting JSON: {e}")
        return jsonify({"error": str(e)}), 500


# --- Sensor Health Monitoring API ---
@app.route("/api/health")
def health_check():
    """Get sensor health status and statistics."""
    return jsonify({
        "sensor_health": sensor_health,
        "database_status": check_database_health(),
        "blynk_status": check_blynk_connection(),
        "uptime": get_uptime()
    })


@app.route("/api/health/history")
def health_history():
    """Get sensor health history from database."""
    try:
        hours = request.args.get('hours', 24, type=int)
        query = """
            SELECT * FROM sensor_health_log 
            WHERE timestamp >= DATE_SUB(NOW(), INTERVAL %(hours)s HOUR)
            ORDER BY timestamp DESC
        """
        df = pd.read_sql(query, engine, params={"hours": hours})
        return df.to_json(orient="records", date_format='iso')
    except Exception as e:
        return jsonify({"error": str(e)}), 500


def check_database_health():
    """Check if database connection is healthy."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {"status": "healthy", "message": "Database connection OK"}
    except Exception as e:
        return {"status": "error", "message": str(e)}


def check_blynk_connection():
    """Check if Blynk API is accessible."""
    try:
        data = validator.blynk_fetcher.fetch_weather_data("temperature")
        if data is not None:
            return {"status": "connected", "message": "Blynk API accessible"}
        return {"status": "error", "message": "Could not fetch data from Blynk"}
    except Exception as e:
        return {"status": "error", "message": str(e)}


# Track start time for uptime calculation
start_time = datetime.now()

def get_uptime():
    """Get application uptime."""
    uptime = datetime.now() - start_time
    return {
        "seconds": int(uptime.total_seconds()),
        "formatted": str(uptime).split('.')[0]
    }


# --- Statistics API ---
@app.route("/api/stats")
def get_statistics():
    """Get statistical summary of weather data."""
    try:
        period = request.args.get('period', '24h')
        
        if period == '24h':
            interval = "1 DAY"
        elif period == '7d':
            interval = "7 DAY"
        elif period == '30d':
            interval = "30 DAY"
        else:
            interval = "1 DAY"
        
        query = f"""
            SELECT 
                COUNT(*) as total_readings,
                AVG(temperature) as avg_temperature,
                MIN(temperature) as min_temperature,
                MAX(temperature) as max_temperature,
                AVG(humidity) as avg_humidity,
                MIN(humidity) as min_humidity,
                MAX(humidity) as max_humidity,
                AVG(pressure) as avg_pressure,
                SUM(CASE WHEN rain = 1 THEN 1 ELSE 0 END) as rain_readings,
                MIN(timestamp) as first_reading,
                MAX(timestamp) as last_reading
            FROM weather_data 
            WHERE timestamp >= DATE_SUB(NOW(), INTERVAL {interval})
        """
        
        with engine.connect() as connection:
            result = connection.execute(text(query)).fetchone()
        
        if result:
            return jsonify({
                "period": period,
                "total_readings": result[0],
                "temperature": {
                    "average": round(result[1], 2) if result[1] else None,
                    "min": round(result[2], 2) if result[2] else None,
                    "max": round(result[3], 2) if result[3] else None
                },
                "humidity": {
                    "average": round(result[4], 2) if result[4] else None,
                    "min": round(result[5], 2) if result[5] else None,
                    "max": round(result[6], 2) if result[6] else None
                },
                "pressure": {
                    "average": round(result[7], 2) if result[7] else None
                },
                "rain_events": result[8],
                "first_reading": str(result[9]) if result[9] else None,
                "last_reading": str(result[10]) if result[10] else None
            })
        
        return jsonify({"error": "No data available"}), 404
        
    except Exception as e:
        logger.error(f"Error getting statistics: {e}")
        return jsonify({"error": str(e)}), 500


# --- WebSocket Events ---
@socketio.on('connect')
def handle_connect():
    """Handle client connection."""
    logger.info(f"Client connected: {request.sid}")
    emit('connected', {'status': 'connected', 'message': 'Connected to Weather IoT Dashboard'})


@socketio.on('disconnect')
def handle_disconnect():
    """Handle client disconnection."""
    logger.info(f"Client disconnected: {request.sid}")


@socketio.on('request_live_data')
def handle_live_data_request():
    """Send current live data on request."""
    try:
        data = validator.blynk_fetcher.get_all_sensor_data()
        if data:
            emit('live_update', data)
    except Exception as e:
        emit('error', {'message': str(e)})


@socketio.on('subscribe_alerts')
def handle_subscribe_alerts():
    """Subscribe to real-time alerts."""
    emit('alerts_subscribed', {'message': 'Subscribed to real-time alerts'})
    # Send any active alerts
    if active_alerts:
        emit('alert_batch', active_alerts[-10:])


# --- Background Tasks ---
def background_data_collection():
    """Periodically fetch data from Blynk and store it in the database."""
    blynk_fetcher = validator.blynk_fetcher
    logger.info("Starting background data collection thread...")
    
    while True:
        try:
            start_time_fetch = time.time()
            sensor_data = blynk_fetcher.get_all_sensor_data()
            response_time = int((time.time() - start_time_fetch) * 1000)
            
            if sensor_data:
                insert_sensor_data(sensor_data)
                
                # Log health data
                try:
                    with engine.connect() as connection:
                        connection.execute(text("""
                            INSERT INTO sensor_health_log (timestamp, status, response_time_ms)
                            VALUES (:timestamp, :status, :response_time)
                        """), {
                            'timestamp': datetime.now(),
                            'status': 'success',
                            'response_time': response_time
                        })
                        connection.commit()
                except Exception as e:
                    logger.error(f"Error logging health data: {e}")
            else:
                logger.warning("Failed to fetch sensor data from Blynk")
                
        except Exception as e:
            logger.error(f"Error in data collection: {e}")
        
        time.sleep(300)  # Collect data every 5 minutes


def background_ml_tasks():
    """Periodically run ML models to update forecasts."""
    logger.info("Starting background ML tasks thread...")
    
    while True:
        try:
            with engine.connect() as connection:
                count = connection.execute(text("SELECT COUNT(*) FROM weather_data")).scalar()
            
            if count > 10:
                logger.info(f"Running ML tasks with {count} data points...")
                
                # Temperature forecast
                try:
                    temp_forecaster = TemperatureForecast(db_engine=engine)
                    temp_forecaster.generate_forecast()
                except Exception as e:
                    logger.error(f"Temperature forecast error: {e}")
                
                # Rain prediction
                try:
                    rain_predictor = RainPrediction(db_engine=engine)
                    rain_predictor.generate_prediction(days=7)
                except Exception as e:
                    logger.error(f"Rain prediction error: {e}")
                    
            else:
                logger.info(f"Skipping ML tasks: not enough data ({count}/10 required).")

        except Exception as e:
            logger.error(f"Error in background ML tasks: {e}")
        
        time.sleep(3600)  # Run ML tasks every hour


def background_cleanup():
    """Periodically clean up old data based on retention policy."""
    logger.info("Starting background cleanup thread...")
    retention_days = int(os.environ.get('DATA_RETENTION_DAYS', 365))
    
    while True:
        try:
            with engine.connect() as connection:
                # Delete old weather data
                result = connection.execute(text("""
                    DELETE FROM weather_data 
                    WHERE timestamp < DATE_SUB(NOW(), INTERVAL :days DAY)
                """), {'days': retention_days})
                
                # Delete old alerts
                connection.execute(text("""
                    DELETE FROM alerts_history 
                    WHERE timestamp < DATE_SUB(NOW(), INTERVAL :days DAY)
                """), {'days': retention_days})
                
                # Delete old health logs
                connection.execute(text("""
                    DELETE FROM sensor_health_log 
                    WHERE timestamp < DATE_SUB(NOW(), INTERVAL 30 DAY)
                """))
                
                connection.commit()
                logger.info(f"Cleanup completed. Deleted {result.rowcount} old records.")
                
        except Exception as e:
            logger.error(f"Error in cleanup task: {e}")
        
        time.sleep(86400)  # Run cleanup daily


# --- Main Execution ---
if __name__ == "__main__":
    try:
        # Initialize database
        init_db()
        
        # Ensure data directory exists
        os.makedirs('data', exist_ok=True)

        # Start background threads
        data_thread = threading.Thread(target=background_data_collection, daemon=True)
        ml_thread = threading.Thread(target=background_ml_tasks, daemon=True)
        cleanup_thread = threading.Thread(target=background_cleanup, daemon=True)
        
        data_thread.start()
        ml_thread.start()
        cleanup_thread.start()

        # Run with SocketIO
        logger.info("Starting Weather IoT Dashboard server...")
        socketio.run(app, host='0.0.0.0', port=5000, debug=True, use_reloader=False)

    except Exception as e:
        logger.critical(f"Application failed to start: {e}")
