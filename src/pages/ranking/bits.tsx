import type { ReactNode } from 'react'
import { Pill } from '../../ui'

// Piezas chicas del área Ranking.

/** color de la pareja + nombres (para marcadores) */
export function TeamLabel({ side, children }: { side: 'a' | 'b'; children: ReactNode }) {
  return (
    <>
      <span className={`team-dot team-dot--${side}`} aria-hidden />
      <span className="truncate">{children}</span>
    </>
  )
}

/** "▲ 12" · "▼ 8" · "±0" (con texto para lectores de pantalla) */
export function Delta({ value }: { value: number }) {
  if (value === 0) return <>±0</>
  return (
    <>
      <span aria-hidden>{value > 0 ? '▲' : '▼'}</span>
      <span className="sr-only">{value > 0 ? 'subió' : 'bajó'}</span> {Math.abs(value)}
    </>
  )
}

export function DeltaPill({ value }: { value: number }) {
  return (
    <Pill tone={value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral'}>
      <span className="num">
        <Delta value={value} />
      </span>
    </Pill>
  )
}
