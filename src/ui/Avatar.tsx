/* eslint-disable react-refresh/only-export-components */
import { Plus } from 'lucide-react'
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react'

// Avatar: la foto del jugador si tiene (schema v10); si no, sus iniciales en
// neutro (sin un color por jugador: el color en esta app significa algo).
// "Vos" va en tinta invertida (con foto, un aro fino en tinta).

// fotos por id de jugador: las pone la app una vez (App.tsx), así cada
// <Avatar id name /> muestra la foto sin que cada pantalla la busque
const PhotosContext = createContext<Record<string, string>>({})

export function AvatarPhotos({ photos, children }: { photos: Record<string, string>; children: ReactNode }) {
  return <PhotosContext.Provider value={photos}>{children}</PhotosContext.Provider>
}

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

export function Avatar({ id, name, size = 40, me }: AvatarProps) {
  const photo = useContext(PhotosContext)[id]
  const [broken, setBroken] = useState<string | null>(null)
  const style = { '--size': `${size}px` } as CSSProperties
  if (photo && broken !== photo) {
    return (
      <span className={`avatar avatar--photo${me ? ' avatar--me' : ''}`} style={style} aria-hidden>
        <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setBroken(photo)} />
      </span>
    )
  }
  return (
    <span className={`avatar${me ? ' avatar--me' : ''}`} style={style} aria-hidden>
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
