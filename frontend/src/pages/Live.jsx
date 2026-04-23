import { useEffect, useRef, useState, useCallback } from 'react'
import { useOutletContext } from 'react-router-dom'
import axios from 'axios'
import { useSocket } from '../hooks/useSocket'

export default function Live() {
  const RAIN_HUMIDITY_THRESHOLD = 75
  const { apiBase, coords, locationName } = useOutletContext()
  const [live, setLive] = useState(null)
  const [loading, setLoading] = useState(true)
  const [lastUpdate, setLastUpdate] = useState(null)
  const [connectionMode, setConnectionMode] = useState('polling')
  const alertAudioRef = useRef(null)
  const [shortTermPrediction, setShortTermPrediction] = useState(null)
  const [serverAlerts, setServerAlerts] = useState([])
  
  // WebSocket connection (extract base URL without /api)
  const wsUrl = apiBase.replace('/api', '')
  const { isConnected, liveData: socketData, alerts: socketAlerts, subscribeToAlerts } = useSocket(wsUrl)

  // Use WebSocket data when available
  useEffect(() => {
    if (isConnected && socketData) {
      setLive(socketData)
      setLastUpdate(new Date())
      setConnectionMode('websocket')
      setLoading(false)
    }
  }, [isConnected, socketData])

  // Subscribe to alerts when connected
  useEffect(() => {
    if (isConnected) {
      subscribeToAlerts()
    }
  }, [isConnected, subscribeToAlerts])

  // Update server alerts from WebSocket
  useEffect(() => {
    if (socketAlerts.length > 0) {
      setServerAlerts(socketAlerts)
    }
  }, [socketAlerts])

  // Fallback to HTTP polling when WebSocket not available
  useEffect(() => {
    // Skip polling if WebSocket is connected
    if (isConnected) return
    
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const [liveRes, predRes] = await Promise.all([
          axios.get(`${apiBase}/live`),
          axios.get(`${apiBase}/short-term-prediction`)
        ])
        if (cancelled) return
        console.log('Blynk data received:', liveRes.data)
        setLive(liveRes.data)
        setShortTermPrediction(predRes.data)
        setLastUpdate(new Date())
        setConnectionMode('polling')
      } catch (err) {
        console.error('Error fetching live data:', err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    const id = setInterval(load, 5000) // Update every 5 seconds
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [apiBase, isConnected])

  // Load short-term prediction separately (not from WebSocket)
  useEffect(() => {
    async function loadPrediction() {
      try {
        const res = await axios.get(`${apiBase}/short-term-prediction`)
        setShortTermPrediction(res.data)
      } catch (err) {
        console.error('Error fetching prediction:', err)
      }
    }
    loadPrediction()
    const id = setInterval(loadPrediction, 60000) // Update every minute
    return () => clearInterval(id)
  }, [apiBase])

  // Initialize alert audio (simple beep)
  useEffect(() => {
    alertAudioRef.current = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=')
    if (alertAudioRef.current) alertAudioRef.current.volume = 0.5
  }, [])

  // Parse values safely - Blynk can return strings or numbers
  const parseValue = (val) => {
    if (val === null || val === undefined) return null
    const num = parseFloat(val)
    return isNaN(num) ? null : num
  }

  const getRainProbability = (prediction) => {
    if (!prediction) return null

    const direct = Number(prediction.rain_probability)
    if (Number.isFinite(direct)) {
      return Math.max(0, Math.min(100, direct))
    }

    const chanceLabel = String(prediction.rain_chance || '').toLowerCase()
    if (chanceLabel === 'high') return 80
    if (chanceLabel === 'medium') return 50
    if (chanceLabel === 'low') return 20

    return null
  }

  const temp = parseValue(live?.temperature)
  const humidity = parseValue(live?.humidity)
  const rain = parseValue(live?.rain)
  const pressure = parseValue(live?.pressure)
  const light = parseValue(live?.light)
  const rainProbability = getRainProbability(shortTermPrediction)
  const isRainDetected = humidity !== null ? humidity > RAIN_HUMIDITY_THRESHOLD : rain === 1

  // Convert pressure from Pa to hPa
  const pressureHPaValue = pressure ? pressure / 100 : null
  const pressureHPa = pressureHPaValue !== null ? pressureHPaValue.toFixed(2) : '--'
  
  // Rain status (1 = Rain, 0 = No Rain)
  const rainStatus = isRainDetected ? 'Rain Detected' : humidity !== null || rain !== null ? 'Rain is Low' : 'Unknown'
  const rainIcon = isRainDetected ? '🌧️' : '☀️'
  
  // Light status (1 = Day, 0 = Night) - Assuming light sensor is not available in new structure
  // const lightStatus = 'N/A'
  // const lightIcon = '❓'

  // Alert rules (local)
  const localAlerts = []
  if (temp !== null && temp >= 35) {
    localAlerts.push({ code: 'HIGH_TEMP', message: `High temperature: ${temp} °C` })
  }
  if (pressureHPaValue !== null && pressureHPaValue >= 1015) {
    localAlerts.push({ code: 'HIGH_PRESSURE', message: `High pressure: ${pressureHPa} hPa` })
  }
  if (isRainDetected) {
    localAlerts.push({ code: 'RAIN', message: 'Rain detected' })
  }
  
  // Combine local and server alerts
  const allAlerts = [...localAlerts, ...serverAlerts.slice(-5).map(a => ({ 
    code: a.type, 
    message: a.message,
    severity: a.severity 
  }))]

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Live Conditions</h1>
          {/* <p>Streaming latest readings from Blynk IoT sensors (ESP8266).</p> */}
          {locationName && (
            <p className="muted">📍 {locationName}</p>
          )}
          {/* <p className="muted" style={{ fontSize: '0.8rem' }}>
            {isConnected ? '🟢 WebSocket Connected' : '🔴 WebSocket Disconnected'} | 
            Mode: {connectionMode} | 
            {lastUpdate && `Last update: ${lastUpdate.toLocaleTimeString()}`}
          </p> */}
        </div>
      </div>

      {allAlerts.length > 0 && (
        <div className="alert-banner alert-critical">
          <div className="alert-title">⚠️ Active Alerts</div>
          <ul className="alert-list">
            {allAlerts.map((a, idx) => (
              <li key={`${a.code}-${idx}`} className={a.severity === 'critical' ? 'alert-critical' : ''}>
                {a.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid cards-4">
        <LiveCard label="Temperature" value={temp !== null ? `${temp} °C` : '--'} icon="🌡️" isLive={temp !== null} />
        <LiveCard label="Humidity" value={humidity !== null ? `${humidity} %` : '--'} icon="💧" isLive={humidity !== null} />
        <LiveCard label="Pressure" value={`${pressureHPa} hPa`} icon="🧭" isLive={pressure !== null} />
        <LiveCard label="Rain Status" value={rainStatus} icon={rainIcon} isLive={rain !== null} />
      </div>

      {/* <div className="grid cards-4" style={{ marginTop: '1rem' }}>
        <LiveCard label="Day/Night" value={lightStatus} icon={lightIcon} isLive={light !== null} />
      </div> */}

      {/* 2-Hour Short Term Prediction */}
      {shortTermPrediction && (
        <div className="panel" style={{ marginTop: '1.5rem' }}>
          <div className="panel-header">
            <div>
              <h3>🔮 Next 2 Hours Prediction</h3>
              <p className="muted">Short-term forecast based on current trends</p>
            </div>
          </div>
          <div className="grid cards-4" style={{ marginTop: '1rem' }}>
            <div className="forecast-card">
              <div className="forecast-icon">🌡️</div>
              <div>
                <div className="forecast-label">Temperature</div>
                <div className="forecast-value">{shortTermPrediction.predicted_temperature}°C</div>
                <div className="forecast-trend trend-{shortTermPrediction.temp_trend}">
                  {shortTermPrediction.temp_trend === 'rising' && '↗️ Rising'}
                  {shortTermPrediction.temp_trend === 'falling' && '↘️ Falling'}
                  {shortTermPrediction.temp_trend === 'stable' && '➡️ Stable'}
                </div>
              </div>
            </div>
            <div className="forecast-card">
              <div className="forecast-icon">💧</div>
              <div>
                <div className="forecast-label">Humidity</div>
                <div className="forecast-value">{shortTermPrediction.predicted_humidity}%</div>
                <div className="forecast-trend trend-{shortTermPrediction.humidity_trend}">
                  {shortTermPrediction.humidity_trend === 'rising' && '↗️ Rising'}
                  {shortTermPrediction.humidity_trend === 'falling' && '↘️ Falling'}
                  {shortTermPrediction.humidity_trend === 'stable' && '➡️ Stable'}
                </div>
              </div>
            </div>
            <div className="forecast-card">
              <div className="forecast-icon">🌧️</div>
              <div>
                <div className="forecast-label">Rain Chance</div>
                <div className="forecast-value">{rainProbability !== null ? `${rainProbability}%` : '--'}</div>
                <div className={`forecast-badge ${rainProbability !== null && rainProbability > 60 ? 'high' : rainProbability !== null && rainProbability > 30 ? 'medium' : 'low'}`}>
                  {rainProbability !== null && rainProbability > 60 ? 'High' : rainProbability !== null && rainProbability > 30 ? 'Medium' : 'Low'}
                </div>
              </div>
            </div>
            <div className="forecast-card">
              <div className="forecast-icon">
                {shortTermPrediction.condition === 'Rainy' && '⛈️'}
                {shortTermPrediction.condition === 'Cloudy' && '☁️'}
                {shortTermPrediction.condition === 'Hot' && '🌡️'}
                {shortTermPrediction.condition === 'Cool' && '❄️'}
                {shortTermPrediction.condition === 'Humid' && '💦'}
                {!['Rainy', 'Cloudy', 'Hot', 'Cool', 'Humid'].includes(shortTermPrediction.condition) && '☀️'}
              </div>
              <div>
                <div className="forecast-label">Condition</div>
                <div className="forecast-value" style={{ fontSize: '1.2rem' }}>{shortTermPrediction.condition}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* {lastUpdate && (
        <div className="muted" style={{ marginTop: '1rem' }}>
          🔄 Last updated: {lastUpdate.toLocaleTimeString()} | Auto-refresh every 5 seconds | Readings from ESP8266

              {live && (
                <div className="panel" style={{ marginTop: '1rem', fontSize: '0.9rem' }}>
                  <details>
                    <summary style={{ cursor: 'pointer', fontWeight: 'bold', marginBottom: '0.5rem' }}>
                      🔍 Debug: Raw Blynk Data (Click to expand)
                    </summary>
                    <pre style={{ background: '#f1f5f9', padding: '1rem', borderRadius: '8px', overflow: 'auto' }}>
                      {JSON.stringify(live, null, 2)}
                    </pre>
                    <div style={{ marginTop: '0.5rem', color: '#64748b' }}>
                      <p><strong>How to test if values are updating:</strong></p>
                      <ul style={{ paddingLeft: '1.5rem' }}>
                        <li>Breathe gently on DHT11 sensor → Temperature should rise</li>
                        <li>Cover LDR with hand → Day/Night should change</li>
                        <li>Touch rain sensor with wet finger → Rain status should change</li>
                        <li>Room temperature changes slowly - this is NORMAL</li>
                      </ul>
                    </div>
                  </details>
                </div>
              )}
        </div>
      )} */}

      {loading && <div className="muted">Loading latest readings…</div>}
      {!loading && !live && <div className="error-banner">Unable to load live data from Blynk IoT.</div>}
    </div>
  )
}

function LiveCard({ label, value, icon, isLive }) {
  return (
    <div className={`live-card ${isLive ? 'live-active' : 'live-inactive'}`}>
      <div className="live-icon">{icon}</div>
      <div>
        <div className="live-label">
          {label}
          {isLive && <span className="live-indicator">●</span>}
        </div>
        <div className="live-value">{value}</div>
      </div>
    </div>
  )
}
