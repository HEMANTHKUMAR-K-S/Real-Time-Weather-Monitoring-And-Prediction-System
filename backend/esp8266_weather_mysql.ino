#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_BMP085.h>
#include <DHT.h>

#define BLYNK_PRINT Serial
#include <ESP8266WiFi.h>
#include <BlynkSimpleEsp8266.h>
#include <ESP8266HTTPClient.h>

// ---------------- Hardware ----------------
#define RAIN_PIN D7
#define LDR_PIN D6
#define BUZZER_PIN D0
#define DHTPIN D5
#define DHTTYPE DHT11

// Most modules are active-low (LOW means triggered).
// If your widget is always OFF/ON incorrectly, toggle these flags.
const bool RAIN_ACTIVE_LOW = true;
const bool LDR_ACTIVE_LOW = true;
const float RAIN_HUMIDITY_THRESHOLD = 75.0;
 
LiquidCrystal_I2C lcd(0x27, 16, 2);
Adafruit_BMP085 bmp;
DHT dht(DHTPIN, DHTTYPE);

// ---------------- Blynk ----------------
#define BLYNK_TEMPLATE_ID "TMPL3DuXpgbqO"
#define BLYNK_TEMPLATE_NAME "weather monitoring"
#define BLYNK_AUTH_TOKEN "AL6M9IRtUywaW0JDvbRTzUPoLspP1cRG"

char ssid[] = "WEATHERIOT";
char pass[] = "WEATHERIOT";

// ---------------- Backend Ingest ----------------
// Replace 192.168.1.100 with the PC IP that runs your Flask backend.
// Endpoint created in backend/app.py -> POST /api/ingest
const char *INGEST_URL = "http://192.168.1.100:5000/api/ingest";

// Optional API key. Leave empty if INGEST_API_KEY is not configured in backend .env.
const char *INGEST_API_KEY = "";

// ---------------- State ----------------
float temperature = NAN;
float humidity = NAN;
float pressureValue = NAN;
int rainDetected = 0;
int isDay = 0;

unsigned long lastReadMs = 0;
unsigned long lastUploadMs = 0;
const unsigned long READ_INTERVAL_MS = 3000;
const unsigned long UPLOAD_INTERVAL_MS = 10000;

void buzz(unsigned int ms) {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(ms);
  digitalWrite(BUZZER_PIN, LOW);
}

void showLine(const String &line1, const String &line2) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(line1);
  lcd.setCursor(0, 1);
  lcd.print(line2);
}

bool readSensors() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();

  if (isnan(h) || isnan(t)) {
    Serial.println("DHT read failed");
    showLine("DHT Read Failed", "Check sensor...");
    return false;
  }

  float p = bmp.readPressure();
  int ldrRaw = digitalRead(LDR_PIN);

  humidity = h;
  temperature = t;
  pressureValue = p;
  rainDetected = (humidity > RAIN_HUMIDITY_THRESHOLD) ? 1 : 0;
  isDay = LDR_ACTIVE_LOW ? ((ldrRaw == LOW) ? 1 : 0) : ((ldrRaw == HIGH) ? 1 : 0);
  Serial.print("Temp: ");
  Serial.print(temperature);
  Serial.print(" C, Hum: ");
  Serial.print(humidity);
  Serial.print(" %, Pressure: ");
  Serial.print(pressureValue);
  Serial.print(" Pa, Rain: ");
  Serial.print(rainDetected);
  Serial.print(", Day: ");
  Serial.println(isDay);

  return true;
}

void writeToBlynk() {
  // Keep these aligned with backend/blynk_fetch.py (V1..V4).
  Blynk.virtualWrite(V1, temperature);
  Blynk.virtualWrite(V2, humidity);
  Blynk.virtualWrite(V3, pressureValue);
  Blynk.virtualWrite(V4, rainDetected);

  // Optional extra channel for LDR/day-night status.
  Blynk.virtualWrite(V0, isDay);
}

void sendToBackend() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected, skipping HTTP upload");
    return;
  }

  WiFiClient client;
  HTTPClient http;

  if (!http.begin(client, INGEST_URL)) {
    Serial.println("HTTP begin failed");
    return;
  }

  http.addHeader("Content-Type", "application/json");
  if (strlen(INGEST_API_KEY) > 0) {
    http.addHeader("X-API-Key", INGEST_API_KEY);
  }

  String payload = "{";
  payload += "\"temperature\":" + String(temperature, 2) + ",";
  payload += "\"humidity\":" + String(humidity, 2) + ",";
  payload += "\"pressure\":" + String(pressureValue, 2) + ",";
  payload += "\"rain\":" + String(rainDetected);
  payload += "}";

  int code = http.POST(payload);
  String body = http.getString();

  Serial.print("Ingest status: ");
  Serial.println(code);
  Serial.print("Ingest body: ");
  Serial.println(body);

  http.end();
}

void updateDisplayAndAlerts() {
  String line1 = "T:" + String(temperature, 1) + "C H:" + String(humidity, 0) + "%";
  String line2 = (rainDetected ? "Rain " : "NoRain ");
  line2 += (isDay ? "Day" : "Night");
  showLine(line1, line2);

  if (temperature >= 40.0) {
    showLine("Heat storm alert", "High temp!");
    buzz(500);
  }

  if (humidity > RAIN_HUMIDITY_THRESHOLD) {
    showLine("Rain likely", "High humidity");
    buzz(500);
  }
}

void setup() {
  Serial.begin(115200);

  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LDR_PIN, INPUT);
  pinMode(RAIN_PIN, INPUT);

  lcd.begin();
  showLine("Weather Monitor", "Starting...");

  dht.begin();

  if (!bmp.begin()) {
    Serial.println("BMP085 not found. Check wiring.");
    showLine("BMP085 Error", "Check wiring");
    while (true) {
      delay(1000);
    }
  }

  Blynk.begin(BLYNK_AUTH_TOKEN, ssid, pass);

  showLine("System Ready", "WiFi + Blynk OK");
  delay(800);
}

void loop() {
  Blynk.run();

  unsigned long now = millis();

  if (now - lastReadMs >= READ_INTERVAL_MS) {
    lastReadMs = now;

    if (readSensors()) {
      updateDisplayAndAlerts();
      writeToBlynk();
    }
  }

  if (now - lastUploadMs >= UPLOAD_INTERVAL_MS) {
    lastUploadMs = now;

    if (!isnan(temperature) && !isnan(humidity) && !isnan(pressureValue)) {
      sendToBackend();
    }
  }
}
