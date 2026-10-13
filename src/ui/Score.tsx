import { Delete } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { isComplete, setWinner, withAutoThird, type SetDraft } from '../lib/score'
import { matchWinner, type SetScore } from '../lib/types'

// ---------- marcador de solo lectura ----------

export function ScoreBoard({ sets, teamA, teamB }: { sets: SetScore[]; teamA: ReactNode; teamB: ReactNode }) {
  const w = matchWinner(sets)
  return (
    <div className="scoreboard" style={{ '--sets': sets.length } as CSSProperties}>
      <div className={`scoreboard__team${w === 'A' ? ' scoreboard__team--win' : ''}`}>{teamA}</div>
      {sets.map((s, i) => (
        <div key={`a${i}`} className={`scoreboard__cell${s.a > s.b ? ' scoreboard__cell--win' : ''}`}>
          {s.a}
        </div>
      ))}
      <div className={`scoreboard__team${w === 'B' ? ' scoreboard__team--win' : ''}`}>{teamB}</div>
      {sets.map((s, i) => (
        <div key={`b${i}`} className={`scoreboard__cell${s.b > s.a ? ' scoreboard__cell--win' : ''}`}>
          {s.b}
        </div>
      ))}
    </div>
  )
}

// ---------- carga: marcador editable + teclado propio ----------
// Sin teclado del sistema y sin "0" adelante. Avanza solo:
// set1 A → set1 B → set2 A → set2 B (→ set 3 si quedó 1-1).

type ScoreInputProps = {
  sets: SetDraft[]
  onChange: (sets: SetDraft[]) => void
  teamA: ReactNode
  teamB: ReactNode
}

export function ScoreInput({ sets, onChange, teamA, teamB }: ScoreInputProps) {
  const firstEmpty = sets.findIndex((s) => s.a === null || s.b === null)
  const initial = firstEmpty < 0 ? 0 : sets[firstEmpty].a === null ? firstEmpty * 2 : firstEmpty * 2 + 1
  const [cursor, setCursor] = useState(initial)
  const [long, setLong] = useState(false) // teclado de sets largos (8+)

  const setIdx = Math.floor(cursor / 2)
  const side: 'a' | 'b' = cursor % 2 === 0 ? 'a' : 'b'

  const write = (value: number | null) => {
    const next = sets.map((s, i) => (i === setIdx ? { ...s, [side]: value } : s))
    const withThird = withAutoThird(next)
    onChange(withThird)
    setLong(false)
    if (value === null) return
    const nextCursor = cursor + 1
    if (nextCursor < withThird.length * 2) setCursor(nextCursor)
  }

  const backspace = () => {
    if (sets[setIdx]?.[side] !== null) {
      write(null)
      return
    }
    // set extra vacío al final: se quita
    const cur = sets[setIdx]
    if (setIdx === sets.length - 1 && setIdx >= 2 && cur.a === null && cur.b === null) {
      onChange(sets.slice(0, -1))
      setCursor(setIdx * 2 - 1)
      return
    }
    // casillero vacío: vuelve al anterior y lo borra
    if (cursor === 0) return
    const prev = cursor - 1
    const pi = Math.floor(prev / 2)
    const ps: 'a' | 'b' = prev % 2 === 0 ? 'a' : 'b'
    let next = sets.map((s, i) => (i === pi ? { ...s, [ps]: null } : s))
    // si se rompe el 1-1, el 3er set vacío desaparece
    if (next.length === 3 && pi < 2 && next[2].a === null && next[2].b === null) next = next.slice(0, 2)
    onChange(next)
    setCursor(prev)
  }

  const cell = (i: number, s: 'a' | 'b') => {
    const idx = i * 2 + (s === 'a' ? 0 : 1)
    const v = sets[i][s]
    const set = sets[i]
    const won = isComplete(set) && setWinner(set) === (s === 'a' ? 'A' : 'B')
    return (
      <button
        key={idx}
        type="button"
        className={`score-input__cell${v === null ? ' score-input__cell--empty' : ''}`}
        aria-current={cursor === idx}
        aria-label={`Set ${i + 1}, ${s === 'a' ? 'pareja 1' : 'pareja 2'}: ${v ?? 'vacío'}`}
        style={won ? { color: 'var(--accent-text)' } : undefined}
        onClick={() => {
          setCursor(idx)
          setLong(false)
        }}
      >
        {v ?? '–'}
      </button>
    )
  }

  const keys = long ? [8, 9, 10, 11, 12, 13, 14, 15] : [0, 1, 2, 3, 4, 5, 6, 7]

  return (
    <div className="score-input">
      <div className="score-input__grid" style={{ '--sets': sets.length } as CSSProperties}>
        <span />
        {sets.map((_, i) => (
          <span key={i} className="score-input__setlabel">
            Set {i + 1}
          </span>
        ))}
        <div className="scoreboard__team score-input__team">{teamA}</div>
        {sets.map((_, i) => cell(i, 'a'))}
        <div className="scoreboard__team score-input__team">{teamB}</div>
        {sets.map((_, i) => cell(i, 'b'))}
      </div>
      <div className="keypad" role="group" aria-label="Games">
        {keys.map((k) => (
          <button key={k} type="button" className="keypad__key" onClick={() => write(k)}>
            {k}
          </button>
        ))}
        <button
          type="button"
          className="keypad__key keypad__key--fn"
          aria-label={long ? 'Números del 0 al 7' : 'Números del 8 al 15'}
          onClick={() => setLong(!long)}
        >
          {long ? '0–7' : '8+'}
        </button>
        <button
          type="button"
          className="keypad__key keypad__key--fn"
          onClick={() => {
            onChange([...sets, { a: null, b: null }])
            setCursor(sets.length * 2)
          }}
          disabled={sets.length >= 5}
          style={{ gridColumn: 'span 2' }}
        >
          + Set
        </button>
        <button type="button" className="keypad__key keypad__key--fn" aria-label="Borrar" onClick={backspace}>
          <Delete size={22} aria-hidden />
        </button>
      </div>
    </div>
  )
}
