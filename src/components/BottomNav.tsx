import { NavLink, useLocation } from 'react-router-dom'

const tabs = [
  { to: '/', icon: '📅', label: 'Fechas' },
  { to: '/ranking', icon: '🏆', label: 'Ranking' },
  { to: '/partidos', icon: '🎾', label: 'Partidos' },
  { to: '/armar', icon: '⚖️', label: 'Armar' },
  { to: '/plata', icon: '💰', label: 'Plata' },
]

export function BottomNav() {
  const location = useLocation()
  const isPartidos = location.pathname.startsWith('/cargar') || location.pathname.startsWith('/partidos')
  return (
    <nav className="bottom-nav">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.to === '/'}
          className={({ isActive }) => (isActive || (t.to === '/partidos' && isPartidos) ? 'active' : '')}
        >
          <span className="icon" aria-hidden>
            {t.icon}
          </span>
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}
