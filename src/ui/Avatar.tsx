/* eslint-disable react-refresh/only-export-components */
import { Plus } from 'lucide-react'
import type { CSSProperties } from 'react'

// Avatar de iniciales con un color fijo por jugador (mismo color en todos
// los dispositivos: sale de un hash del id).

const HUES = ['#5b9cff', '#ff9f43', '#b38bff', '#3fd0c9', '#ff7eb3', '#e5b93a', '#8ad86b', '#ff8a6b']
const SKIP = new Set(['el', 'la', 'los', 'las', 'de', 'del'])

export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w && !SKIP.has(w.toLowerCase()))
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

export function hueOf(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return HUES[h % HUES.length]
}

type AvatarProps = {
  id: string
  name: string
  size?: number
  me?: boolean
}

export function Avatar({ id, name, size = 40, me }: AvatarProps) {
  return (
    <span
      className={`avatar${me ? ' avatar--me' : ''}`}
      style={{ '--size': `${size}px`, '--hue': hueOf(id) } as CSSProperties}
      aria-hidden
    >
      {initials(name)}
    </span>
  )
}

export function EmptyAvatar({ size = 40 }: { size?: number }) {
  return (
    <span className="avatar avatar--empty" style={{ '--size': `${size}px` } as CSSProperties} aria-hidden>
      <Plus size={size * 0.45} strokeWidth={2} />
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
