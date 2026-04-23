# Weather IoT Dashboard - Enhanced Version

A comprehensive weather monitoring dashboard that collects data from ESP8266 sensors via Blynk IoT, stores it in MySQL, and provides ML-based forecasting.

## Features

### Core Features
- **Real-time Monitoring**: Live sensor data from Blynk IoT (temperature, humidity, pressure, rain)
- **Historical Data**: MySQL database storage with date-range queries
- **ML Forecasting**: SARIMAX temperature forecasting and RandomForest rain prediction
- **Sensor Validation**: Real-time accuracy validation with confusion matrix analysis

### Enhanced Features (New!)
- **WebSocket Real-time Updates**: Instant data updates via Socket.IO
- **Weather Alerts System**: Configurable threshold alerts for all sensors
- **Data Export**: Export data as CSV or JSON
- **Sensor Health Monitoring**: Track sensor status, response times, and success rates
- **Statistics Dashboard**: View aggregated statistics by period (24h, 7d, 30d)
- **Alert History**: Historical alert tracking in database

## Setup Instructions

### Backend Setup

1. **Install Python Dependencies**
```bash
cd backend
pip install -r requirements.txt
```

2. **Configure Environment Variables**
```bash
# Copy the example env file
cp .env.example .env

# Edit .env with your settings
nano .env
```

Required environment variables:
```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=weather_dashboard
DB_PORT=3306
BLYNK_TOKEN=your_blynk_auth_token
```

3. **Create MySQL Database**
```sql
CREATE DATABASE weather_dashboard;
```

4. **Run the Backend**
```bash
python app.py
```

The server will start on `http://localhost:5000`

### Frontend Setup

1. **Install Node Dependencies**
```bash
cd frontend
npm install
```

2. **Configure API Base URL** (optional)
Create `.env` file in frontend folder:
```env
VITE_API_BASE=http://localhost:5000/api
```

3. **Run Development Server**
```bash
npm run dev
```

## API Endpoints

### Data Endpoints
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/live` | GET | Current sensor readings from Blynk |
| `/api/history` | GET | Historical weather data (limit parameter) |
| `/api/date?date=YYYY-MM-DD` | GET | Data for specific date |
| `/api/date-range?start=&end=` | GET | Data for date range |
| `/api/temp-forecast` | GET | ML temperature forecast |
| `/api/rain-prediction` | GET | ML rain probability prediction |
| `/api/short-term-prediction` | GET | 2-hour prediction based on trends |

### Validation Endpoints
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/validate` | GET | Sensor validation report |
| `/api/confusion-matrix` | GET | Rain sensor confusion matrix |

### Alerts Endpoints
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/alerts` | GET | Current active alerts |
| `/api/alerts/history` | GET | Historical alerts (days parameter) |
| `/api/alerts/thresholds` | GET/POST | Get or update alert thresholds |

### Health & Export Endpoints
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | System health status |
| `/api/health/history` | GET | Health log history |
| `/api/stats?period=24h` | GET | Statistical summary |
| `/api/export/csv` | GET | Export data as CSV |
| `/api/export/json` | GET | Export data as JSON |

## WebSocket Events

Connect to the same URL as the API base (without `/api`).

### Events from Server
- `live_update` - Real-time sensor data
- `alert` - New alert triggered
- `alert_batch` - Multiple alerts

### Events to Server
- `request_live_data` - Request current readings
- `subscribe_alerts` - Subscribe to alert notifications

## Database Schema

### weather_data
```sql
CREATE TABLE weather_data (
    id INT AUTO_INCREMENT PRIMARY KEY,
    timestamp DATETIME,
    temperature FLOAT,
    humidity FLOAT,
    pressure FLOAT,
    rain FLOAT,
    INDEX idx_timestamp (timestamp)
);
```

### alerts_history
```sql
CREATE TABLE alerts_history (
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
```

### sensor_health_log
```sql
CREATE TABLE sensor_health_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    timestamp DATETIME,
    status VARCHAR(20),
    response_time_ms INT,
    error_message TEXT,
    INDEX idx_timestamp (timestamp)
);
```

## Blynk Pin Configuration

| Pin | Sensor | Description |
|-----|--------|-------------|
| V1 | Temperature | DHT11/DHT22 temperature |
| V2 | Humidity | DHT11/DHT22 humidity |
| V3 | Pressure | BMP180/BMP280 pressure (Pa) |
| V4 | Rain | Rain sensor (0/1) |

## Background Tasks

The backend runs three background threads:

1. **Data Collection** (every 5 minutes)
   - Fetches sensor data from Blynk
   - Stores in MySQL database
   - Checks alert thresholds
   - Emits WebSocket updates

2. **ML Tasks** (every hour)
   - Trains temperature forecast model
   - Generates rain predictions
   - Updates forecast CSV files

3. **Cleanup** (daily)
   - Removes old data based on retention policy
   - Default retention: 365 days

## Alert Thresholds (Configurable)

| Alert | Default Value |
|-------|---------------|
| High Temperature | 35°C |
| Low Temperature | 5°C |
| High Humidity | 90% |
| Low Humidity | 20% |
| Low Pressure | 98000 Pa |
| High Pressure | 104000 Pa |

## Tech Stack

### Backend
- Flask + Flask-SocketIO
- SQLAlchemy + MySQL
- Pandas, NumPy, Scikit-learn
- Statsmodels (SARIMAX)

### Frontend
- React 19 + Vite
- React Router v7
- Chart.js + react-chartjs-2
- Socket.IO Client
- Axios

## License

MIT License
