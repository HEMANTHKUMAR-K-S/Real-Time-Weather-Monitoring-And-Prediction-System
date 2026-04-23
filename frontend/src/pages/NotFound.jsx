import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="page">
      <h1>404 - Not Found</h1>
      <p className="muted">The page you are looking for does not exist.</p>
      <Link className="btn primary" to="/">Go Home</Link>
    </div>
  )
}
