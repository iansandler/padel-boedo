import { CalendarCheck, Flame, Handshake, type LucideIcon } from 'lucide-react'
import type { Badge, BadgeKey } from '../../lib/badges'

// Insignias en la UI: íconos chicos de una sola tinta (text-2), nunca color.
// En la tabla ocupan lo mínimo al lado del nombre; el detalle va en el jugador.

const ICON: Record<BadgeKey, LucideIcon> = {
  racha: Flame,
  presente: CalendarCheck,
  dupla: Handshake,
}

/** el ícono de una insignia, decorativo (el texto de al lado la nombra) */
export function BadgeIcon({ badge, size }: { badge: BadgeKey; size: number }) {
  const Icon = ICON[badge]
  return <Icon size={size} strokeWidth={1.75} aria-hidden />
}

/**
 * Los íconos al lado del nombre; cada uno se lee por su título ("En racha").
 * `decorative`: solo visuales (el título queda de tooltip) para cuando el
 * nombre de la insignia se dice en otro lado (ver BadgeSrText).
 */
export function BadgeIcons({
  badges,
  size = 13,
  decorative,
}: {
  badges: Badge[] | undefined
  size?: number
  decorative?: boolean
}) {
  if (!badges || badges.length === 0) return null
  return (
    <span className="rank-badges" aria-hidden={decorative || undefined}>
      {badges.map((b) =>
        decorative ? (
          <span key={b.key} className="rank-badges__item" title={b.title}>
            <BadgeIcon badge={b.key} size={size} />
          </span>
        ) : (
          <span key={b.key} className="rank-badges__item" role="img" aria-label={b.title} title={b.title}>
            <BadgeIcon badge={b.key} size={size} />
          </span>
        ),
      )}
    </span>
  )
}

/** las insignias dichas para el lector de pantalla (", insignias: En racha y Presente") */
export function BadgeSrText({ badges }: { badges: Badge[] | undefined }) {
  if (!badges || badges.length === 0) return null
  const titles = badges.map((b) => b.title)
  const list = titles.length === 1 ? titles[0] : `${titles.slice(0, -1).join(', ')} y ${titles[titles.length - 1]}`
  return <span className="sr-only">{`, ${titles.length === 1 ? 'insignia' : 'insignias'}: ${list}`}</span>
}
