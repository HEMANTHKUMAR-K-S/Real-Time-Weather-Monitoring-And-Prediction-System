import { NavLink, Outlet } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import useWebhookRefresh from '../hooks/useWebhookRefresh'
import './Layout.css'

const API_BASE = import.meta.env.VITE_API_BASE || '/api'

export default function Layout() {
  const [time, setTime] = useState(new Date())
  const [coords, setCoords] = useState(null)
  const [locationName, setLocationName] = useState('IoT Weather Station')

  // Webhook refresh hook (simulated via polling fallback)
  useWebhookRefresh()

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    // ⬇️ CHANGE THIS TO WHERE YOUR ESP8266 IS INSTALLED ⬇️
    // Examples:
    // 'Home, Mumbai' or 'Office, Hyderabad' or 'Rooftop, Bangalore'
    // 'Garden, New Delhi' or 'Balcony, Chennai' or 'Lab Room 301'
    const customLocation = ''  // ⬅️ CHANGE THIS!
    
    setLocationName(customLocation)
    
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
            <div className="brand-title"> Weather Monitoring System </div>
            <div className="brand-subtitle">Real-time monitoring & ML forecasts</div>
          </div>
        </div>
        <nav className="nav">
          {[
            { to: '/', label: 'Overview' },
            { to: '/live', label: 'Live' },
            { to: '/history', label: 'History' },
            { to: '/forecast', label: 'Forecast' },
            // { to: '/health', label: 'Health' },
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
           {locationName}
          </div>
        </div>
      </header>

      <main className="app-main">
        <Outlet context={{ apiBase: API_BASE, coords, locationName }} />
      </main>

      <footer className="app-footer">
        <div className="copyright">&copy; {new Date().getFullYear()} Real Time Weather Monitoring System . All rights reserved.</div>
        <div className="footer-links">
          <a href="#">Status</a>
          <a href="#">Docs</a>
          <a href="#">Webhook Setup</a>
        </div>
      </footer>
    </div>
  )
}
