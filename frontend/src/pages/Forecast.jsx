import { useEffect, useState } from 'react'
import { Line, Bar } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Title, Tooltip, Legend, Filler } from 'chart.js'
import { useOutletContext } from 'react-router-dom'
import axios from 'axios'

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Title, Tooltip, Legend, Filler)

export default function Forecast() {
  const { apiBase } = useOutletContext()
  const [tempForecast, setTempForecast] = useState([])
  const [rainForecast, setRainForecast] = useState([])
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
      .slice(0, 10)
      .map((item, index) => ({ ...item, day: index + 1 }))
  }

  const sanitizeRainForecast = (rows) => {
    const list = Array.isArray(rows) ? rows : []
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
      .slice(0, 5)
      .map((item, index) => ({ ...item, day: index + 1 }))
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const [tempRes, rainRes] = await Promise.all([
          axios.get(`${apiBase}/temp-forecast`),
          axios.get(`${apiBase}/rain-prediction`),
        ])
        if (cancelled) return
        setTempForecast(sanitizeTempForecast(tempRes.data))
        setRainForecast(sanitizeRainForecast(rainRes.data))
      } catch (err) {
        console.error(err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [apiBase])

  const tempData = {
    labels: tempForecast.map((f) => `Day ${f.day}`),
    datasets: [
      {
        label: 'Predicted Temperature (°C)',
        data: tempForecast.map((f) => f.predicted_temperature),
        borderColor: '#667eea',
        backgroundColor: 'rgba(102, 126, 234, 0.15)',
        tension: 0.4,
        fill: true,
      },
    ],
  }

  const rainData = {
    labels: rainForecast.map((f) => `Day ${f.day || ''}`),
    datasets: [
      {
        label: 'Rain Probability (%)',
        data: rainForecast.map((f) => f.rain_probability || 0),
        backgroundColor: 'rgba(52, 152, 219, 0.7)',
      },
    ],
  }

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'top',
      },
      tooltip: {
        mode: 'index',
        intersect: false,
      },
    },
    scales: {
      y: {
        beginAtZero: false,
      },
    },
  }

  const rainChartOptions = {
    ...chartOptions,
    scales: {
      y: {
        beginAtZero: true,
        max: 100,
        ticks: {
          callback: function(value) {
            return value + '%'
          }
        }
      },
    },
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Forecast & Analytics</h1>
          <p>Temperature and rain probability for upcoming days.</p>
        </div>
      </div>

      {loading && <div className="muted">Loading forecast…</div>}

      {!loading && (
        <>
          <div className="forecast-stats-grid">
            <div className="forecast-stat">
              <div className="forecast-stat-icon">🌡️</div>
              <div>
                <div className="forecast-stat-label">Temperature Predictions</div>
                <div className="forecast-stat-value">{tempForecast.length} Days</div>
              </div>
            </div>
            <div className="forecast-stat">
              <div className="forecast-stat-icon">🌧️</div>
              <div>
                <div className="forecast-stat-label">Rain Predictions</div>
                <div className="forecast-stat-value">{rainForecast.length} Days</div>
              </div>
            </div>
            <div className="forecast-stat">
              <div className="forecast-stat-icon">📊</div>
              <div>
                <div className="forecast-stat-label">Avg Temp Range</div>
                <div className="forecast-stat-value">
                  {tempForecast.length > 0
                    ? `${Math.min(...tempForecast.map(f => f.predicted_temperature)).toFixed(1)}°C - ${Math.max(...tempForecast.map(f => f.predicted_temperature)).toFixed(1)}°C`
                    : 'N/A'}
                </div>
              </div>
            </div>
          </div>

          <div className="forecast-charts">
            <div className="chart-panel">
              <div className="chart-panel-header">
                <h3>🌡️ Temperature Forecast</h3>
                <p className="chart-subtitle">Predicted temperature over the next 10 days (valid range: 0-41°C)</p>
              </div>
              <div className="chart-container">
                {tempForecast.length > 0 ? (
                  <Line data={tempData} options={chartOptions} />
                ) : (
                  <div className="no-data-message">No temperature forecast data available</div>
                )}
              </div>
            </div>

            <div className="chart-panel">
              <div className="chart-panel-header">
                <h3>🌧️ Rain Probability</h3>
                <p className="chart-subtitle">Likelihood of precipitation for the next 5 days</p>
              </div>
              <div className="chart-container">
                {rainForecast.length > 0 ? (
                  <Bar data={rainData} options={rainChartOptions} />
                ) : (
                  <div className="no-data-message">No rain probability data available</div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
