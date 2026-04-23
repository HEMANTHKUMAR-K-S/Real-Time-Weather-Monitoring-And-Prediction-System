# Blynk IoT Integration - How It Works

## 🌐 Overview
This weather dashboard receives **live sensor data** from an ESP8266 microcontroller connected to Blynk IoT Cloud.

---

## 📡 Data Flow Diagram

```
ESP8266 (DHT11, BMP085, Rain, LDR Sensors)
           ↓
    WiFi Connection
           ↓
   Blynk IoT Cloud ☁️
   (Virtual Pins V0-V4)
           ↓
   HTTP API Endpoint
           ↓
  Your Backend (Flask)
           ↓
  Frontend (React)
```

---

## 🔧 How Data Gets from ESP8266 to Your Website

### 1. **ESP8266 Reads Sensors** (Every 5 seconds)
Your Arduino code reads from:
- **DHT11** → Temperature & Humidity
- **BMP085** → Atmospheric Pressure
- **Rain Sensor (D7)** → Digital pin (HIGH/LOW)
- **LDR Sensor (D6)** → Light detection (Day/Night)

### 2. **ESP8266 Pushes to Blynk Cloud**
```cpp
Blynk.virtualWrite(V0, temperature);  // Sends temp to Blynk
Blynk.virtualWrite(V1, humidity);     // Sends humidity
Blynk.virtualWrite(V2, rain_status);  // 1=Rain, 0=No Rain
Blynk.virtualWrite(V3, light_status); // 1=Day, 0=Night
Blynk.virtualWrite(V4, pressure);     // Pressure in Pa
```

These values are stored in Blynk's cloud database on **Virtual Pins**.

### 3. **Your Backend Fetches from Blynk API**
The Flask backend makes HTTP GET requests to Blynk's API:

```python
# backend/app.py
url = "https://blynk.cloud/external/api/get?token=YOUR_TOKEN&V0&V1&V2&V3&V4"
response = requests.get(url)
data = response.json()
# Returns: {"V0": "25.5", "V1": "60", "V2": "0", "V3": "1", "V4": "101325"}
```

**Blynk API Endpoint:**
```
GET https://blynk.cloud/external/api/get
    ?token=AL6M9IRtUywaW0JDvbRTzUPoLspP1cRG
    &V0&V1&V2&V3&V4
```

### 4. **Frontend Polls Backend**
React frontend requests data every 5 seconds:

```javascript
// frontend/src/pages/Live.jsx
axios.get('http://127.0.0.1:5000/api/live')
  .then(response => {
    // response.data = {V0: 25.5, V1: 60, V2: 0, V3: 1, V4: 101325}
    setLive(response.data)
  })
```

### 5. **Display on Dashboard**
The values are parsed and displayed:

```jsx
Temperature: {live.V0} °C
Humidity: {live.V1} %
Rain: {live.V2 === 1 ? 'Rain Detected' : 'No Rain'}
Day/Night: {live.V3 === 1 ? 'Day Time' : 'Night Time'}
Pressure: {live.V4 / 100} hPa
```

---

## 📋 Virtual Pin Mapping

| Virtual Pin | Sensor       | Data Type | Range         | Unit  |
|-------------|--------------|-----------|---------------|-------|
| **V0**      | Temperature  | Float     | -40 to 60     | °C    |
| **V1**      | Humidity     | Float     | 0 to 100      | %     |
| **V2**      | Rain Sensor  | Binary    | 0 or 1        | bool  |
| **V3**      | Light Sensor | Binary    | 0 or 1        | bool  |
| **V4**      | Pressure     | Integer   | 87000-108000  | Pa    |

---

## 🔑 Authentication

Your Blynk Auth Token: `AL6M9IRtUywaW0JDvbRTzUPoLspP1cRG`

**This token:**
- ✅ Identifies your specific device in Blynk Cloud
- ✅ Allows reading virtual pin values
- ✅ Must be kept secure (don't share publicly)
- ✅ Can be regenerated in Blynk Console if compromised

---

## 🔄 Update Frequency

| Component        | Update Interval |
|------------------|-----------------|
| ESP8266 → Blynk  | 5 seconds       |
| Frontend → Backend | 5 seconds     |
| Total Latency    | ~5-10 seconds   |

The dashboard shows **near real-time** data with minimal delay!

---

## 🛠️ Customizing Your Location

In `frontend/src/components/Layout.jsx`:

```javascript
// Line 23-26
const customLocation = 'Your City, Your State'  // ⬅️ CHANGE THIS
setLocationName(customLocation)
```

Replace `'Your City, Your State'` with your actual location, for example:
- `'Hyderabad, Telangana'`
- `'Mumbai, Maharashtra'`
- `'New York, USA'`

---

## ✅ Sensor Validation with Confusion Matrix

The **Validation** page (`/validation`) performs:

### 1. **Range Validation**
Checks if sensor values are within expected ranges:
- Temperature: -40°C to 60°C
- Humidity: 0% to 100%
- Pressure: 870 to 1080 hPa
- Binary sensors: 0 or 1

### 2. **Confusion Matrix**
For binary sensors (rain/light), creates a confusion matrix:

```
                Predicted
           No Rain | Rain
         ┌─────────┼──────┐
Actual   │   TN    │  FP  │  No Rain
         ├─────────┼──────┤
         │   FN    │  TP  │  Rain
         └─────────┴──────┘
```

- **TN** = True Negative (correctly said no rain)
- **TP** = True Positive (correctly detected rain)
- **FP** = False Positive (false alarm)
- **FN** = False Negative (missed rain)

**Accuracy** = (TP + TN) / Total × 100%

---

## 📊 Why This Is a "Live" Website

✅ **No Static Datasets** - All data comes from real sensors  
✅ **Real-Time Updates** - Data refreshes every 5 seconds  
✅ **Cloud-Connected** - ESP8266 → Blynk Cloud → Your Website  
✅ **Validated Accuracy** - Confusion matrix proves data integrity  
✅ **True IoT** - Hardware sensors streaming to web dashboard  

---

## 🚀 Running the System

### 1. Start Backend
```powershell
cd backend
python app.py
```
Backend runs on `http://127.0.0.1:5000`

### 2. Start Frontend
```powershell
cd frontend
npm run dev
```
Frontend runs on `http://localhost:5173`

### 3. Power On ESP8266
Make sure your ESP8266 is:
- Connected to WiFi (`WEATHERIOT`)
- Running the Arduino sketch
- Uploading data to Blynk

---

## 🔍 Troubleshooting

### "All values showing --"
- Check ESP8266 is powered on and connected to WiFi
- Verify Blynk token is correct
- Check internet connection
- Open browser console (F12) to see API errors

### "Static values not updating"
- Ensure ESP8266 is running the loop() function
- Check Serial Monitor for "Blynk connected" message
- Verify sensors are connected correctly

### "Confusion matrix error"
- This appears if not enough data collected yet
- Wait a few minutes for system to collect samples
- Refresh the Validation page

---

## 📱 Blynk Mobile App (Optional)

You can also view your sensor data on your phone:

1. Download **Blynk IoT** app (iOS/Android)
2. Login with your account
3. Add widgets for V0, V1, V2, V3, V4
4. View live data alongside your web dashboard!

---

## 🎯 Summary

**Your weather station:**
1. ✅ Uses real hardware sensors (DHT11, BMP085, Rain, LDR)
2. ✅ Transmits data via WiFi to Blynk Cloud
3. ✅ Your website fetches data from Blynk API
4. ✅ Displays live readings every 5 seconds
5. ✅ Validates accuracy with confusion matrix
6. ✅ Shows your custom location
7. ✅ Works 24/7 as long as ESP8266 is powered

**This is a TRUE live IoT weather monitoring system!** 🌦️

---

## 📝 Change Your Location

Edit this line in `frontend/src/components/Layout.jsx`:
```javascript
const customLocation = 'Hyderabad, Telangana'  // ⬅️ YOUR LOCATION HERE
```

Save the file and the dashboard will show your location instead of a famous place!
