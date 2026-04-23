import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import useWebhookRefresh from '../hooks/useWebhookRefresh'
import './Layout.css'

const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:5000/api'

export default function Layout() {
  const location = useLocation()
  const [time, setTime] = useState(new Date())
  const [geoStatus, setGeoStatus] = useState('granted')
  const [coords, setCoords] = useState(null)
  const [locationName, setLocationName] = useState('IoT Weather Station')

  // Webhook refresh hook (simulated via polling fallback)
  useWebhookRefresh()

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    // ⬇️ CHANGE THIS TO YOUR ACTUAL LOCATION ⬇️
    // Examples: 'Mumbai, India' or 'New York, USA' or 'Hyderabad, Telangana'
    const customLocation = 'IoT Weather Station'
    
    setLocationName(customLocation)
    setGeoStatus('granted')
    
    // Optionally get coordinates for other features
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude })
        },
        () => {},
        { enableHighAccuracy: false, timeout: 5000 }
      )
    }
  }, [])

  const clock = useMemo(
    () =>
      time.toLocaleString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }),
    [time]
  )

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="logo">🌍</span>
          <div>
            <div className="brand-title">Weather Analytics</div>
            <div className="brand-subtitle">Real-time monitoring & ML forecasts</div>
          </div>
        </div>
        <nav className="nav">
          {[
            { to: '/', label: 'Overview' },
            { to: '/live', label: 'Live' },
            { to: '/history', label: 'History' },
            { to: '/forecast', label: 'Forecast' },
            // { to: '/validation', label: 'Validation' },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="header-meta">
          <div className="clock">{clock}</div>
          <div className={`geo geo-granted`}>
            📍 {locationName}
          </div>
        </div>
      </header>

      <main className="app-main">
        <Outlet context={{ apiBase: API_BASE, coords, locationName }} />
      </main>

      <footer className="app-footer">
        <div>Powered by Weather forecasts</div>
        <div className="footer-links">
          <a href="#">Status</a>
          <a href="#">Docs</a>
          <a href="#">Webhook Setup</a>
        </div>
      </footer>
    </div>
  )
}
