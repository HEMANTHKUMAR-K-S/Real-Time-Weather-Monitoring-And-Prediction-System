import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import axios from 'axios'

export default function History() {
  const { apiBase } = useOutletContext()
  const [date, setDate] = useState('')
  const [results, setResults] = useState([])
  const [history, setHistory] = useState([])
  const [futureForecast, setFutureForecast] = useState(null)
  const [searchMode, setSearchMode] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [notificationPermission, setNotificationPermission] = useState('default')
  const [lastAlertKey, setLastAlertKey] = useState('')

  const RAIN_ALERT_THRESHOLD = 60

  const playRainAlertSound = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)()
      const oscillator = audioCtx.createOscillator()
      const gainNode = audioCtx.createGain()

      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(880, audioCtx.currentTime)
      gainNode.gain.setValueAtTime(0.15, audioCtx.currentTime)

      oscillator.connect(gainNode)
      gainNode.connect(audioCtx.destination)

      oscillator.start()
      oscillator.stop(audioCtx.currentTime + 0.2)
    } catch (err) {
      console.error('Unable to play alert sound:', err)
    }
  }

  const sendRainNotification = (message) => {
    if (!('Notification' in window)) return
    if (notificationPermission !== 'granted') return

    try {
      new Notification('Weather Rain Alert', {
        body: message,
      })
    } catch (err) {
      console.error('Unable to show browser notification:', err)
    }
  }

  const parsePayload = (payload) => {
    if (Array.isArray(payload)) return payload
    if (typeof payload === 'string') {
      try {
        const parsed = JSON.parse(payload)
        return Array.isArray(parsed) ? parsed : []
      } catch {
        return []
      }
    }
    return []
  }

  const getFutureOffsetDays = (targetDate) => {
    const selected = new Date(targetDate)
    selected.setHours(0, 0, 0, 0)

    const today = new Date()
    today.setHours(0, 0, 0, 0)

    return Math.floor((selected - today) / (1000 * 60 * 60 * 24))
  }

  useEffect(() => {
    if ('Notification' in window) {
      setNotificationPermission(Notification.permission)
    }

    async function loadHistory() {
      try {
        const res = await axios.get(`${apiBase}/history`)
        setHistory(parsePayload(res.data))
      } catch (err) {
        console.error(err)
      }
    }
    loadHistory()
  }, [apiBase])

  useEffect(() => {
    if (!futureForecast?.date) return

    const probability = Number(futureForecast.rainProbability)
    if (Number.isNaN(probability) || probability < RAIN_ALERT_THRESHOLD) return

    const alertKey = `${futureForecast.date}-${Math.round(probability)}`
    if (lastAlertKey === alertKey) return

    const message = `High rain chance on ${futureForecast.date}: ${probability.toFixed(1)}%`
    sendRainNotification(message)
    playRainAlertSound()
    setLastAlertKey(alertKey)
  }, [futureForecast, lastAlertKey])

  const loadFutureForecast = async (selectedDate) => {
    const offsetDays = getFutureOffsetDays(selectedDate)

    if (offsetDays <= 0) {
      setFutureForecast(null)
      return
    }

    const [tempRes, rainRes] = await Promise.all([
      axios.get(`${apiBase}/temp-forecast`),
      axios.get(`${apiBase}/rain-prediction`),
    ])

    const tempForecast = parsePayload(tempRes.data)
    const rainForecast = parsePayload(rainRes.data)

    const dayKey = offsetDays
    const tempDay = tempForecast.find((item) => Number(item.day) === dayKey)
    const rainDay = rainForecast.find((item) => Number(item.day) === dayKey)

    if (!tempDay && !rainDay) {
      setFutureForecast(null)
      setErrorMessage(
        `No forecast available for the selected day. Try a nearer date within ${Math.max(tempForecast.length, rainForecast.length)} forecast days.`
      )
      return
    }

    setFutureForecast({
      date: selectedDate,
      dayOffset: dayKey,
      temperature: tempDay?.predicted_temperature ?? null,
      minTemp: tempDay?.confidence_interval_lower ?? null,
      maxTemp: tempDay?.confidence_interval_upper ?? null,
      rainProbability: rainDay?.rain_probability ?? null,
    })
  }

  const onSearch = async () => {
    if (!date) return
    setLoading(true)
    setErrorMessage('')
    setResults([])
    setFutureForecast(null)

    if ('Notification' in window && Notification.permission === 'default') {
      try {
        const permission = await Notification.requestPermission()
        setNotificationPermission(permission)
      } catch (err) {
        console.error('Notification permission request failed:', err)
      }
    }

    try {
      const offsetDays = getFutureOffsetDays(date)

      if (offsetDays > 0) {
        setSearchMode('future')
        await loadFutureForecast(date)
      } else {
        setSearchMode('past')
        const res = await axios.get(`${apiBase}/date`, { params: { date } })
        setResults(parsePayload(res.data))
      }
    } catch (err) {
      console.error(err)
      setErrorMessage('Unable to load weather details for the selected date.')
    } finally {
      setLoading(false)
    }
  }

  const rainProbabilityValue =
    futureForecast?.rainProbability !== null && futureForecast?.rainProbability !== undefined
      ? Number(futureForecast.rainProbability)
      : null

  const rainAlertActive =
    rainProbabilityValue !== null &&
    !Number.isNaN(rainProbabilityValue) &&
    rainProbabilityValue >= RAIN_ALERT_THRESHOLD

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>History</h1>
          <p>Pick any date to view recorded history or future forecast details.</p>
        </div>
      </div>

      <div className="panel">
        <div className="search-row">
          <label className="label">Date</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <button className="btn primary" onClick={onSearch} disabled={!date || loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </div>
        <div className="results">
          {loading && <div className="muted">Loading…</div>}
          {!loading && errorMessage && <div className="error-banner">{errorMessage}</div>}

          {!loading && searchMode === 'past' && results.length === 0 && date && !errorMessage && (
            <div className="muted">No records for selected date.</div>
          )}

          {!loading && searchMode === 'past' && results.length > 0 && (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Temp (°C)</th>
                  <th>Humidity (%)</th>
                  <th>Pressure (Pa)</th>
                  <th>Rain</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, idx) => (
                  <tr key={idx}>
                    <td>{r.timestamp}</td>
                    <td>{r.temperature}</td>
                    <td>{r.humidity}</td>
                    <td>{r.pressure ? (r.pressure / 100).toFixed(1) : '--'}</td>
                    <td>{r.rain === 1 ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {!loading && searchMode === 'future' && futureForecast && (
            <div className="panel" style={{ marginTop: '1rem' }}>
              <header className="panel-header">
                <div>
                  <h2>Forecast For {futureForecast.date}</h2>
                  <p>Predicted weather details for selected future date.</p>
                </div>
              </header>

              {rainAlertActive && (
                <div className="alert-banner alert-critical">
                  <div className="alert-title">Rain Alert</div>
                  <div>
                    Rain probability is {Number(futureForecast.rainProbability).toFixed(1)}%. Please carry rain protection.
                  </div>
                  <div className="muted" style={{ marginTop: '0.3rem' }}>
                    Browser notification and alert sound triggered.
                  </div>
                </div>
              )}

              <div className="grid cards-3" style={{ marginTop: '1rem' }}>
                <div className="stat-card tone-info">
                  <div className="stat-icon">🌡️</div>
                  <div className="stat-body">
                    <div className="stat-title">Predicted Temperature</div>
                    <div className="stat-value">
                      {futureForecast.temperature !== null
                        ? `${Number(futureForecast.temperature).toFixed(1)}°C`
                        : '--'}
                    </div>
                    <div className="stat-subtitle">
                      Range: {futureForecast.minTemp !== null ? Number(futureForecast.minTemp).toFixed(1) : '--'}°C to{' '}
                      {futureForecast.maxTemp !== null ? Number(futureForecast.maxTemp).toFixed(1) : '--'}°C
                    </div>
                  </div>
                </div>

                <div className={`stat-card ${rainAlertActive ? 'tone-danger' : 'tone-good'}`}>
                  <div className="stat-icon">🌧️</div>
                  <div className="stat-body">
                    <div className="stat-title">Rain Probability</div>
                    <div className="stat-value">
                      {futureForecast.rainProbability !== null
                        ? `${Number(futureForecast.rainProbability).toFixed(1)}%`
                        : '--'}
                    </div>
                    <div className="stat-subtitle">
                      {rainAlertActive
                        ? `High chance of rain (>= ${RAIN_ALERT_THRESHOLD}%)`
                        : `Low to moderate rain chance (< ${RAIN_ALERT_THRESHOLD}%)`}
                    </div>
                  </div>
                </div>

                <div className="stat-card">
                  <div className="stat-icon">📅</div>
                  <div className="stat-body">
                    <div className="stat-title">Forecast Horizon</div>
                    <div className="stat-value">Day +{futureForecast.dayOffset}</div>
                    <div className="stat-subtitle">Based on trained ML forecast output</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="panel">
        <header className="panel-header">
          <div>
            <h2>Full History (latest 50)</h2>
            <p>Snapshot from backend CSV.</p>
          </div>
        </header>
        <div className="history-grid">
          {history.slice(0, 50).map((r, idx) => (
            <div key={idx} className="history-card">
              <div className="history-date">{r.timestamp}</div>
              <div className="history-row">
                <span>Temp</span>
                <strong>{r.temperature}°C</strong>
              </div>
              <div className="history-row">
                <span>Humidity</span>
                <strong>{r.humidity}%</strong>
              </div>
              <div className="history-row">
                <span>Rain</span>
                <strong>{r.rain === 1 ? 'Yes' : 'No'}</strong>
              </div>
            </div>
          ))}
          {history.length === 0 && <div className="muted">No history loaded yet.</div>}
        </div>
      </div>
    </div>
  )
}
