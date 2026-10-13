/* eslint-disable react-refresh/only-export-components */
import { Plus } from 'lucide-react'
import type { CSSProperties } from 'react'

// Avatar de iniciales, neutro (sin un color por jugador: el color en esta app
// significa algo). "Vos" va en tinta invertida.

const SKIP = new Set(['el', 'la', 'los', 'las', 'de', 'del'])

export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w && !SKIP.has(w.toLowerCase()))
  if (words.length === 0) return '?'
  // una sola palabra: una letra, como iOS ("IA" se leía como "inteligencia artificial")
  if (words.length === 1) return words[0][0].toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

type AvatarProps = {
  /** identifica al jugador (estable; hoy no cambia el dibujo) */
  id: string
  name: string
  size?: number
  me?: boolean
}

export function Avatar({ name, size = 40, me }: AvatarProps) {
  return (
    <span className={`avatar${me ? ' avatar--me' : ''}`} style={{ '--size': `${size}px` } as CSSProperties} aria-hidden>
      {initials(name)}
    </span>
  )
}

export function EmptyAvatar({ size = 40 }: { size?: number }) {
  return (
    <span className="avatar avatar--empty" style={{ '--size': `${size}px` } as CSSProperties} aria-hidden>
      <Plus size={size * 0.42} strokeWidth={1.75} />
    </span>
  )
}

export function AvatarStack({ people, size = 28 }: { people: { id: string; name: string }[]; size?: number }) {
  return (
    <span className="avatar-stack">
      {people.map((p) => (
        <Avatar key={p.id} id={p.id} name={p.name} size={size} />
      ))}
    </span>
  )
}
