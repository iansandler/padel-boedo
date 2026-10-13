import type { LucideIcon } from 'lucide-react'

/** ícono cuadrado al inicio de una fila de ajustes */
export function RowIcon({ icon: Icon, tone }: { icon: LucideIcon; tone?: 'accent' | 'danger' }) {
  return (
    <span className={`perfil-row-icon${tone ? ` perfil-row-icon--${tone}` : ''}`} aria-hidden>
      <Icon size={18} strokeWidth={2.2} />
    </span>
  )
}
