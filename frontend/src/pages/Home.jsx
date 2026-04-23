import { useEffect, useState } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import axios from 'axios'

export default function Home() {
  const { apiBase } = useOutletContext()
  const [live, setLive] = useState(null)
  const [rain, setRain] = useState(null)
  const [forecast, setForecast] = useState([])
  const [loading, setLoading] = useState(true)

  const sanitizeTempForecast = (rows) => {
    const list = Array.isArray(rows) ? rows : []
    return list
      .map((item) => ({
        ...item,
        day: Number(item.day),
        predicted_temperature: Number(item.predicted_temperature),
      }))
      .filter((item) => Number.isFinite(item.day) && Number.isFinite(item.predicted_temperature))
      .filter((item) => item.predicted_temperature >= 0 && item.predicted_temperature <= 41)
      .sort((a, b) => a.day - b.day)
      .slice(0, 5)
      .map((item, index) => ({ ...item, day: index + 1 }))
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

  const sanitizeRainForecast = (rows) => {
    const list = parsePayload(rows)
    return list
      .map((item) => ({
        ...item,
        day: Number(item.day),
        rain_probability: Number(item.rain_probability),
      }))
      .filter((item) => Number.isFinite(item.day))
      .map((item) => ({
        ...item,
        rain_probability: Number.isFinite(item.rain_probability)
          ? Math.max(0, Math.min(100, item.rain_probability))
          : 0,
      }))
      .sort((a, b) => a.day - b.day)
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const [liveRes, rainRes, tempRes] = await Promise.all([
          axios.get(`${apiBase}/live`),
          axios.get(`${apiBase}/rain-prediction`),
          axios.get(`${apiBase}/temp-forecast`),
        ])
        if (cancelled) return
        console.log('Home - Live data:', liveRes.data)
        setLive(liveRes.data)
        const rainList = sanitizeRainForecast(rainRes.data)
        setRain(rainList[0] || null)
        setForecast(sanitizeTempForecast(tempRes.data))
      } catch (err) {
        console.error(err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    const id = setInterval(load, 30000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [apiBase])

  // Parse Blynk values safely
  const parseValue = (val) => {
    if (val === null || val === undefined) return null
    const num = parseFloat(val)
    return isNaN(num) ? null : num
  }

  const temp = parseValue(live?.temperature)
  const humidity = parseValue(live?.humidity)
  const rainProbability = rain && rain.rain_probability !== null && rain.rain_probability !== undefined
    ? Number(rain.rain_probability)
    : null
  const rainProbabilityDisplay =
    rainProbability !== null && !Number.isNaN(rainProbability)
      ? `${rainProbability.toFixed(1)}%`
      : '--'

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Overview</h1>
          <p>Live snapshot of current conditions, rain probability, and upcoming forecast.</p>
        </div>
        <div className="cta-group">
          <Link className="btn primary" to="/live">View Live</Link>
          <Link className="btn ghost" to="/forecast">Forecast</Link>
        </div>
      </div>

      <div className="grid cards-3">
        <StatCard title="Temperature" value={temp !== null ? `${temp} °C` : '--'} subtitle="Live from Blynk" icon="🌡️" />
        <StatCard title="Humidity" value={humidity !== null ? `${humidity} %` : '--'} subtitle="Live from Blynk" icon="💧" />
        <StatCard title="Rain Probability" value={rainProbabilityDisplay} subtitle="Tomorrow" icon="🌧️" tone={rainProbability !== null && rainProbability > 60 ? 'danger' : rainProbability !== null && rainProbability > 30 ? 'warning' : 'good'} />
      </div>

      <section className="panel">
        <header className="panel-header">
          <div>
            <h2>Next 5 Days (Temp Forecast)</h2>
            <p>Predicted temperature for the next 5 days.</p>
          </div>
          <Link to="/forecast" className="btn ghost">Full Forecast</Link>
        </header>
        <div className="forecast-list">
          {forecast.map((f) => (
            <div key={f.day} className="forecast-item">
              <div>Day {f.day}</div>
              <div className="forecast-temp">{Number(f.predicted_temperature).toFixed(1)}°C</div>
              <div className="forecast-conf">Confidence {Math.round((f.confidence_interval || 0.9) * 100)}%</div>
            </div>
          ))}
          {!loading && forecast.length === 0 && <div className="muted">No forecast data available.</div>}
          {loading && <div className="muted">Loading...</div>}
        </div>
      </section>
    </div>
  )
}

function StatCard({ title, value, subtitle, icon, tone = 'info' }) {
  return (
    <div className={`stat-card tone-${tone}`}>
      <div className="stat-icon">{icon}</div>
      <div className="stat-body">
        <div className="stat-title">{title}</div>
        <div className="stat-value">{value}</div>
        <div className="stat-subtitle">{subtitle}</div>
      </div>
    </div>
  )
}
