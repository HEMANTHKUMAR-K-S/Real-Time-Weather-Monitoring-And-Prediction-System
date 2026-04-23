import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import axios from 'axios'

export default function Alerts() {
  const { apiBase } = useOutletContext()
  const [alerts, setAlerts] = useState([])
  const [history, setHistory] = useState([])
  const [thresholds, setThresholds] = useState({})
  const [loading, setLoading] = useState(true)
  const [editMode, setEditMode] = useState(false)
  const [tempThresholds, setTempThresholds] = useState({})

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const [alertsRes, historyRes, thresholdsRes] = await Promise.all([
          axios.get(`${apiBase}/alerts`),
          axios.get(`${apiBase}/alerts/history?days=7`),
          axios.get(`${apiBase}/alerts/thresholds`)
        ])
        setAlerts(alertsRes.data.active_alerts || [])
        setHistory(historyRes.data || [])
        setThresholds(thresholdsRes.data || {})
        setTempThresholds(thresholdsRes.data || {})
      } catch (err) {
        console.error('Error loading alerts:', err)
      } finally {
        setLoading(false)
      }
    }
    load()
    
    // Auto-refresh every 30 seconds
    const interval = setInterval(load, 30000)
    return () => clearInterval(interval)
  }, [apiBase])

  const saveThresholds = async () => {
    try {
      await axios.post(`${apiBase}/alerts/thresholds`, tempThresholds)
      setThresholds(tempThresholds)
      setEditMode(false)
    } catch (err) {
      console.error('Error saving thresholds:', err)
    }
  }

  const getSeverityClass = (severity) => {
    switch (severity) {
      case 'critical': return 'severity-critical'
      case 'warning': return 'severity-warning'
      case 'info': return 'severity-info'
      default: return ''
    }
  }

  const getSeverityIcon = (severity) => {
    switch (severity) {
      case 'critical': return '🔴'
      case 'warning': return '🟡'
      case 'info': return '🔵'
      default: return '⚪'
    }
  }

  if (loading) {
    return (
      <div className="page">
        <div className="muted">Loading alerts...</div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Weather Alerts</h1>
          <p>Configure alert thresholds and view alert history</p>
        </div>
      </div>

      {/* Active Alerts */}
      <div className="panel">
        <h3>🚨 Active Alerts ({alerts.length})</h3>
        {alerts.length === 0 ? (
          <p className="muted">No active alerts - all conditions are normal</p>
        ) : (
          <div className="alerts-list">
            {alerts.slice(-10).reverse().map((alert, idx) => (
              <div key={idx} className={`alert-item ${getSeverityClass(alert.severity)}`}>
                <span className="alert-icon">{getSeverityIcon(alert.severity)}</span>
                <div className="alert-content">
                  <div className="alert-message">{alert.message}</div>
                  <div className="alert-meta">
                    <span className="alert-type">{alert.type}</span>
                    <span className="alert-time">
                      {new Date(alert.timestamp).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Alert Thresholds Configuration */}
      <div className="panel">
        <div className="panel-header">
          <h3>⚙️ Alert Thresholds</h3>
          {!editMode ? (
            <button className="btn ghost" onClick={() => setEditMode(true)}>
              Edit Thresholds
            </button>
          ) : (
            <div>
              <button className="btn primary" onClick={saveThresholds}>Save</button>
              <button className="btn ghost" onClick={() => {
                setTempThresholds(thresholds)
                setEditMode(false)
              }}>Cancel</button>
            </div>
          )}
        </div>
        
        <div className="thresholds-grid">
          <ThresholdItem
            label="High Temperature (°C)"
            value={editMode ? tempThresholds.temperature_high : thresholds.temperature_high}
            onChange={(v) => setTempThresholds({...tempThresholds, temperature_high: v})}
            editMode={editMode}
            icon="🌡️"
          />
          <ThresholdItem
            label="Low Temperature (°C)"
            value={editMode ? tempThresholds.temperature_low : thresholds.temperature_low}
            onChange={(v) => setTempThresholds({...tempThresholds, temperature_low: v})}
            editMode={editMode}
            icon="❄️"
          />
          <ThresholdItem
            label="High Humidity (%)"
            value={editMode ? tempThresholds.humidity_high : thresholds.humidity_high}
            onChange={(v) => setTempThresholds({...tempThresholds, humidity_high: v})}
            editMode={editMode}
            icon="💧"
          />
          <ThresholdItem
            label="Low Humidity (%)"
            value={editMode ? tempThresholds.humidity_low : thresholds.humidity_low}
            onChange={(v) => setTempThresholds({...tempThresholds, humidity_low: v})}
            editMode={editMode}
            icon="🏜️"
          />
          <ThresholdItem
            label="Low Pressure (Pa)"
            value={editMode ? tempThresholds.pressure_low : thresholds.pressure_low}
            onChange={(v) => setTempThresholds({...tempThresholds, pressure_low: v})}
            editMode={editMode}
            icon="⬇️"
          />
          <ThresholdItem
            label="High Pressure (Pa)"
            value={editMode ? tempThresholds.pressure_high : thresholds.pressure_high}
            onChange={(v) => setTempThresholds({...tempThresholds, pressure_high: v})}
            editMode={editMode}
            icon="⬆️"
          />
        </div>
      </div>

      {/* Alert History */}
      <div className="panel">
        <h3>📜 Alert History (Last 7 Days)</h3>
        {history.length === 0 ? (
          <p className="muted">No alerts in the past 7 days</p>
        ) : (
          <div className="history-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th>Severity</th>
                  <th>Message</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 50).map((h, idx) => (
                  <tr key={idx} className={getSeverityClass(h.severity)}>
                    <td>{new Date(h.timestamp).toLocaleString()}</td>
                    <td>{h.alert_type}</td>
                    <td>
                      <span className={`badge ${getSeverityClass(h.severity)}`}>
                        {getSeverityIcon(h.severity)} {h.severity}
                      </span>
                    </td>
                    <td>{h.message}</td>
                    <td>{h.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function ThresholdItem({ label, value, onChange, editMode, icon }) {
  return (
    <div className="threshold-item">
      <span className="threshold-icon">{icon}</span>
      <div className="threshold-content">
        <label>{label}</label>
        {editMode ? (
          <input
            type="number"
            value={value || ''}
            onChange={(e) => onChange(parseFloat(e.target.value))}
          />
        ) : (
          <span className="threshold-value">{value}</span>
        )}
      </div>
    </div>
  )
}
