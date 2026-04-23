import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import axios from 'axios'

export default function Health() {
  const { apiBase } = useOutletContext()
  const [health, setHealth] = useState(null)
  const [stats, setStats] = useState(null)
  const [healthHistory, setHealthHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [statsPeriod, setStatsPeriod] = useState('24h')

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const [healthRes, statsRes, historyRes] = await Promise.all([
          axios.get(`${apiBase}/health`),
          axios.get(`${apiBase}/stats?period=${statsPeriod}`),
          axios.get(`${apiBase}/health/history?hours=24`)
        ])
        setHealth(healthRes.data)
        setStats(statsRes.data)
        setHealthHistory(historyRes.data || [])
      } catch (err) {
        console.error('Error loading health data:', err)
      } finally {
        setLoading(false)
      }
    }
    load()
    
    // Auto-refresh every 30 seconds
    const interval = setInterval(load, 30000)
    return () => clearInterval(interval)
  }, [apiBase, statsPeriod])

  const getStatusColor = (status) => {
    switch (status) {
      case 'healthy':
      case 'connected':
        return 'status-healthy'
      case 'warning':
      case 'degraded':
        return 'status-warning'
      case 'critical':
      case 'error':
        return 'status-critical'
      default:
        return 'status-unknown'
    }
  }

  const getStatusIcon = (status) => {
    switch (status) {
      case 'healthy':
      case 'connected':
        return '✅'
      case 'warning':
      case 'degraded':
        return '⚠️'
      case 'critical':
      case 'error':
        return '❌'
      default:
        return '❓'
    }
  }

  const exportData = (format) => {
    window.open(`${apiBase}/export/${format}`, '_blank')
  }

  if (loading) {
    return (
      <div className="page">
        <div className="muted">Loading health data...</div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>System Health</h1>
          <p>Monitor sensor health, system status, and data statistics</p>
        </div>
        <div className="cta-group">
          <button className="btn primary" onClick={() => exportData('csv')}>
            📥 Export CSV
          </button>
          <button className="btn ghost" onClick={() => exportData('json')}>
            📥 Export JSON
          </button>
        </div>
      </div>

      {/* System Status Cards */}
      <div className="grid cards-4">
        <StatusCard
          title="Sensor Status"
          status={health?.sensor_health?.status}
          icon={getStatusIcon(health?.sensor_health?.status)}
          details={`${health?.sensor_health?.successful_reads || 0} successful reads`}
        />
        <StatusCard
          title="Database"
          status={health?.database_status?.status}
          icon={getStatusIcon(health?.database_status?.status)}
          details={health?.database_status?.message}
        />
        <StatusCard
          title="Blynk API"
          status={health?.blynk_status?.status}
          icon={getStatusIcon(health?.blynk_status?.status)}
          details={health?.blynk_status?.message}
        />
        <StatusCard
          title="Uptime"
          status="healthy"
          icon="⏱️"
          details={health?.uptime?.formatted || 'Unknown'}
        />
      </div>

      {/* Sensor Health Details */}
      {health?.sensor_health && (
        <div className="panel">
          <h3>📡 Sensor Health Metrics</h3>
          <div className="grid cards-4" style={{ marginTop: '1rem' }}>
            <MetricCard
              label="Total Reads"
              value={health.sensor_health.total_reads}
              icon="📊"
            />
            <MetricCard
              label="Successful Reads"
              value={health.sensor_health.successful_reads}
              icon="✅"
            />
            <MetricCard
              label="Success Rate"
              value={health.sensor_health.total_reads > 0 
                ? `${((health.sensor_health.successful_reads / health.sensor_health.total_reads) * 100).toFixed(1)}%`
                : 'N/A'}
              icon="📈"
            />
            <MetricCard
              label="Consecutive Failures"
              value={health.sensor_health.consecutive_failures}
              icon={health.sensor_health.consecutive_failures > 0 ? '⚠️' : '✅'}
            />
          </div>
          {health.sensor_health.last_successful_read && (
            <p className="muted" style={{ marginTop: '1rem' }}>
              Last successful read: {new Date(health.sensor_health.last_successful_read).toLocaleString()}
            </p>
          )}
        </div>
      )}

      {/* Statistics Panel */}
      {stats && (
        <div className="panel">
          <div className="panel-header">
            <h3>📊 Data Statistics</h3>
            <div className="period-selector">
              <button 
                className={`btn ${statsPeriod === '24h' ? 'primary' : 'ghost'}`}
                onClick={() => setStatsPeriod('24h')}
              >24h</button>
              <button 
                className={`btn ${statsPeriod === '7d' ? 'primary' : 'ghost'}`}
                onClick={() => setStatsPeriod('7d')}
              >7 Days</button>
              <button 
                className={`btn ${statsPeriod === '30d' ? 'primary' : 'ghost'}`}
                onClick={() => setStatsPeriod('30d')}
              >30 Days</button>
            </div>
          </div>
          
          <div className="stats-grid">
            <StatGroup title="Temperature" icon="🌡️">
              <StatItem label="Average" value={`${stats.temperature?.average || '--'}°C`} />
              <StatItem label="Min" value={`${stats.temperature?.min || '--'}°C`} />
              <StatItem label="Max" value={`${stats.temperature?.max || '--'}°C`} />
            </StatGroup>
            
            <StatGroup title="Humidity" icon="💧">
              <StatItem label="Average" value={`${stats.humidity?.average || '--'}%`} />
              <StatItem label="Min" value={`${stats.humidity?.min || '--'}%`} />
              <StatItem label="Max" value={`${stats.humidity?.max || '--'}%`} />
            </StatGroup>
            
            <StatGroup title="Pressure" icon="🧭">
              <StatItem label="Average" value={stats.pressure?.average ? `${(stats.pressure.average / 100).toFixed(1)} hPa` : '--'} />
            </StatGroup>
            
            <StatGroup title="Rain Events" icon="🌧️">
              <StatItem label="Total" value={stats.rain_events || 0} />
              <StatItem label="Readings" value={stats.total_readings || 0} />
            </StatGroup>
          </div>
          
          {stats.first_reading && stats.last_reading && (
            <p className="muted" style={{ marginTop: '1rem' }}>
              Data range: {new Date(stats.first_reading).toLocaleDateString()} - {new Date(stats.last_reading).toLocaleDateString()}
            </p>
          )}
        </div>
      )}

      {/* Health History */}
      {healthHistory.length > 0 && (
        <div className="panel">
          <h3>📜 Recent Health Log</h3>
          <div className="history-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Status</th>
                  <th>Response Time</th>
                </tr>
              </thead>
              <tbody>
                {healthHistory.slice(0, 20).map((h, idx) => (
                  <tr key={idx}>
                    <td>{new Date(h.timestamp).toLocaleString()}</td>
                    <td>
                      <span className={`badge ${getStatusColor(h.status)}`}>
                        {getStatusIcon(h.status)} {h.status}
                      </span>
                    </td>
                    <td>{h.response_time_ms}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function StatusCard({ title, status, icon, details }) {
  const getStatusClass = (status) => {
    switch (status) {
      case 'healthy':
      case 'connected':
        return 'tone-good'
      case 'warning':
      case 'degraded':
        return 'tone-warning'
      case 'critical':
      case 'error':
        return 'tone-danger'
      default:
        return ''
    }
  }

  return (
    <div className={`stat-card ${getStatusClass(status)}`}>
      <div className="stat-icon">{icon}</div>
      <div className="stat-body">
        <div className="stat-title">{title}</div>
        <div className="stat-value" style={{ textTransform: 'capitalize' }}>{status}</div>
        <div className="stat-subtitle">{details}</div>
      </div>
    </div>
  )
}

function MetricCard({ label, value, icon }) {
  return (
    <div className="metric-card">
      <div className="metric-icon">{icon}</div>
      <div className="metric-content">
        <div className="metric-label">{label}</div>
        <div className="metric-value">{value}</div>
      </div>
    </div>
  )
}

function StatGroup({ title, icon, children }) {
  return (
    <div className="stat-group">
      <div className="stat-group-header">
        <span>{icon}</span>
        <h4>{title}</h4>
      </div>
      <div className="stat-group-items">{children}</div>
    </div>
  )
}

function StatItem({ label, value }) {
  return (
    <div className="stat-item">
      <span className="stat-item-label">{label}</span>
      <span className="stat-item-value">{value}</span>
    </div>
  )
}
