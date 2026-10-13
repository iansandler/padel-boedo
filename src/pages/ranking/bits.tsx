import type { ReactNode } from 'react'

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

/** "+12" · "−8" · "±0" (con texto para lectores de pantalla) */
export function Delta({ value }: { value: number }) {
  if (value === 0) return <>±0</>
  return (
    <>
      <span aria-hidden>{value > 0 ? '+' : '−'}</span>
      <span className="sr-only">{value > 0 ? 'subió ' : 'bajó '}</span>
      {Math.abs(value)}
    </>
  )
}

/** el delta como texto: verde si sube, rojo si baja (sin píldora) */
export function DeltaText({ value, className }: { value: number; className?: string }) {
  const tone = value > 0 ? ' t-positive' : value < 0 ? ' t-negative' : ''
  return (
    <span className={`rank-delta num${tone}${className ? ` ${className}` : ''}`}>
      <Delta value={value} />
    </span>
  )
}
