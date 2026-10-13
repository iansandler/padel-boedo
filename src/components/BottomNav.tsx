import { CalendarDays, CircleUserRound, Trophy, Wallet, type LucideIcon } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'

// 4 pestañas: el registro de las fechas (anotarse, resultados), competir, pagar y "yo".
const tabs: { to: string; icon: LucideIcon; label: string; match: string[] }[] = [
  { to: '/', icon: CalendarDays, label: 'Registro', match: ['/', '/fecha'] },
  { to: '/ranking', icon: Trophy, label: 'Ranking', match: ['/ranking', '/jugador', '/partido', '/armar'] },
  { to: '/plata', icon: Wallet, label: 'Plata', match: ['/plata'] },
  { to: '/perfil', icon: CircleUserRound, label: 'Perfil', match: ['/perfil', '/reglas', '/guia', '/privacidad'] },
]

export function BottomNav({ dots = {} }: { dots?: Record<string, boolean> }) {
  const { pathname } = useLocation()
  const isActive = (t: (typeof tabs)[number]) =>
    t.match.some((m) => (m === '/' ? pathname === '/' : pathname === m || pathname.startsWith(m + '/')))
  return (
    <nav className="bottom-nav" aria-label="Secciones">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} className={`bottom-nav__item${isActive(t) ? ' active' : ''}`} end>
          <span className="bottom-nav__icon">
            <t.icon size={23} strokeWidth={isActive(t) ? 2 : 1.6} aria-hidden />
            {dots[t.to] && <span className="bottom-nav__dot" aria-label="Pendiente" />}
          </span>
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}
