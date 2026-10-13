import type { LucideIcon } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { PageHeader } from '../../ui'
import '../../styles/perfil.css'

// Páginas públicas (Reglas, Privacidad): se ven sin sesión y sin barra.
// Adentro de la app muestran "atrás" a Perfil.
export function InfoPage({ title, children }: { title: string; children: ReactNode }) {
  const { group } = useData()
  const { hash } = useLocation()
  const inApp = group !== null

  // se llega desde abajo de Perfil: arrancar arriba, o en la tarjeta del
  // #ancla (/reglas#ranking, link viejo /puntos)
  useEffect(() => {
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
    if (target) target.scrollIntoView({ block: 'start' })
    else window.scrollTo(0, 0)
  }, [hash])

  return (
    <main className={inApp ? 'page' : 'page page--bare'}>
      <PageHeader title={title} back={inApp ? '/perfil' : undefined} />
      {children}
      <p className="t-footnote t-center">Pádel Boedo</p>
    </main>
  )
}

export function InfoCard({
  icon: Icon,
  title,
  id,
  children,
}: {
  icon: LucideIcon
  title: string
  id?: string
  children: ReactNode
}) {
  return (
    <section id={id} className="card perfil-info" aria-labelledby={id ? `${id}-title` : undefined}>
      <div className="perfil-info__head">
        <span className="perfil-info__icon" aria-hidden>
          <Icon size={18} strokeWidth={2.2} />
        </span>
        <h2 className="t-title-3" id={id ? `${id}-title` : undefined}>
          {title}
        </h2>
      </div>
      {children}
    </section>
  )
}

export function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="perfil-bullets">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}
