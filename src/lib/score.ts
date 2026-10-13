import { matchWinner, type SetScore } from './types'

// Resultado en edición: los casilleros arrancan vacíos (nunca "0" de arranque).
export type SetDraft = { a: number | null; b: number | null }

export const emptySets = (): SetDraft[] => [
  { a: null, b: null },
  { a: null, b: null },
]

export const isComplete = (s: SetDraft): s is SetScore => s.a !== null && s.b !== null

export function setWinner(s: SetScore): 'A' | 'B' | null {
  return s.a > s.b ? 'A' : s.b > s.a ? 'B' : null
}

/** 3 sets: si los dos primeros quedan 1-1, aparece el tercero solo */
export function withAutoThird(sets: SetDraft[]): SetDraft[] {
  if (sets.length !== 2) return sets
  const [s1, s2] = sets
  if (!isComplete(s1) || !isComplete(s2)) return sets
  const w1 = setWinner(s1)
  const w2 = setWinner(s2)
  if (w1 && w2 && w1 !== w2) return [...sets, { a: null, b: null }]
  return sets
}

export function completeSets(sets: SetDraft[]): SetScore[] {
  return sets.filter(isComplete).filter((s) => !(s.a === 0 && s.b === 0))
}

/** null = válido; si no, el motivo corto */
export function scoreProblem(sets: SetDraft[]): string | null {
  const partial = sets.findIndex((s) => (s.a === null) !== (s.b === null))
  if (partial >= 0) return `Completá el set ${partial + 1}`
  if (completeSets(sets).length === 0) return 'Falta el resultado'
  return null
}

/** aviso suave (no bloquea): un set que no parece terminado */
export function scoreWarning(sets: SetDraft[]): string | null {
  const odd = completeSets(sets).findIndex((s) => {
    const hi = Math.max(s.a, s.b)
    const lo = Math.min(s.a, s.b)
    if (hi === lo) return true // empate en games
    if (hi < 6) return true // nadie llegó a 6
    if (hi === 6 && lo === 5) return true // 6-5 no termina un set
    if (hi === 7 && lo < 5) return true // 7-x solo con 5 o 6
    return hi > 7 && hi - lo !== 2 // set largo: diferencia de 2
  })
  return odd >= 0 ? `¿El set ${odd + 1} terminó así?` : null
}

export function winnerOf(sets: SetDraft[]): 'A' | 'B' | 'draw' | null {
  const done = completeSets(sets)
  if (done.length === 0) return null
  return matchWinner(done)
}
