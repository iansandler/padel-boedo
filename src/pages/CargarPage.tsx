import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { todayAR as today } from '../lib/dates'
import { computeAll } from '../lib/ratings'
import { matchWinner, newId, type Match, type SetScore } from '../lib/types'

type Slot = 'a1' | 'a2' | 'b1' | 'b2'

// Set en edición: vacío hasta que se escribe (nada de "0" de arranque, que
// dejaba "06" al tipear).
type SetDraft = { a: number | null; b: number | null }
const emptySets = (): SetDraft[] => [
  { a: null, b: null },
  { a: null, b: null },
]
const isComplete = (s: SetDraft): s is SetScore => s.a !== null && s.b !== null

export function CargarSection() {
  const { players, matches, saveMatch, events, signups } = useData()
  const navigate = useNavigate()
  const { id: editId } = useParams()
  const [searchParams] = useSearchParams()
  const editing = editId ? matches.find((m) => m.id === editId) : undefined

  // prellenado desde una noche de abono cerrada (Fechas → "Cargar resultado").
  // Si la fecha tiene parejas definidas, se respetan EXACTAS.
  const prefillEventId = searchParams.get('event')
  const prefillEvent = !editing && prefillEventId ? events.find((e) => e.id === prefillEventId) : undefined
  const prefillPlayers =
    prefillEvent && prefillEvent.pairs.length === 2
      ? [...prefillEvent.pairs[0], ...prefillEvent.pairs[1]]
      : prefillEvent
        ? signups.filter((s) => s.eventId === prefillEvent.id && s.status === 'jugo').map((s) => s.playerId)
        : []
  const prefill = prefillEvent && prefillPlayers.length === 4 ? { date: prefillEvent.date, ids: prefillPlayers } : null

  const [date, setDate] = useState(editing?.date ?? prefill?.date ?? today())
  const [slots, setSlots] = useState<Record<Slot, string>>({
    a1: editing?.teamA[0] ?? prefill?.ids[0] ?? '',
    a2: editing?.teamA[1] ?? prefill?.ids[1] ?? '',
    b1: editing?.teamB[0] ?? prefill?.ids[2] ?? '',
    b2: editing?.teamB[1] ?? prefill?.ids[3] ?? '',
  })
  const [sets, setSets] = useState<SetDraft[]>(editing?.sets ?? emptySets())
  const scoreRefs = useRef<(HTMLInputElement | null)[]>([])
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deltas, setDeltas] = useState<{ name: string; delta: number; points: number }[] | null>(null)

  const selectable = players.filter((p) => p.active || Object.values(slots).includes(p.id))
  const chosen = Object.values(slots).filter(Boolean)

  const setSlot = (slot: Slot, id: string) => setSlots((prev) => ({ ...prev, [slot]: id }))
  const setScore = (i: number, side: 'a' | 'b', raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2)
    const value = digits === '' ? null : Number(digits)
    setSets((prev) => {
      const next: SetDraft[] = prev.map((s, j) => (j === i ? { ...s, [side]: value } : s))
      // 1-1 en sets → aparece el tercero solo
      if (next.length === 2 && next.filter(isComplete).length === 2) {
        const w = next.map((s) => (s.a! > s.b! ? 'A' : s.b! > s.a! ? 'B' : '='))
        if (w[0] !== '=' && w[1] !== '=' && w[0] !== w[1]) next.push({ a: null, b: null })
      }
      return next
    })
    // un dígito alcanza para un set de pádel: salta al próximo casillero
    // (salvo "1", que puede ser 10, 11…)
    // (después del render: el casillero siguiente puede ser del 3er set recién creado)
    if (digits.length === 2 || (digits.length === 1 && digits !== '1')) {
      const next = i * 2 + (side === 'a' ? 1 : 2)
      setTimeout(() => scoreRefs.current[next]?.focus(), 0)
    }
  }

  const completeSets = sets.filter(isComplete)

  const validation = useMemo(() => {
    if (chosen.length < 4) return 'Elegí los 4 jugadores.'
    if (new Set(chosen).size !== 4) return 'Hay un jugador repetido.'
    const partial = sets.findIndex((s) => (s.a === null) !== (s.b === null))
    if (partial >= 0) return `Completá el set ${partial + 1}.`
    if (completeSets.length === 0) return 'Falta el resultado.'
    return null
  }, [chosen, sets, completeSets.length])

  const warning = useMemo(() => {
    const weird = completeSets.some((s) => Math.max(s.a, s.b) > 7 || (s.a === s.b && s.a > 0))
    return weird ? '¿Set largo o sin terminar? Revisalo; se carga igual.' : null
  }, [completeSets])

  const save = async () => {
    if (validation) return
    setSaving(true)
    setError(null)
    try {
      const match: Match = {
        id: editing?.id ?? newId(),
        date,
        teamA: [slots.a1, slots.a2],
        teamB: [slots.b1, slots.b2],
        sets: completeSets.filter((s) => !(s.a === 0 && s.b === 0)),
        notes: notes.trim() || undefined,
        createdAt: editing?.createdAt ?? new Date().toISOString(),
      }

      // Deltas de puntos para mostrar confirmación: comparar el recompute
      // completo sin y con este partido (es instantáneo a esta escala).
      const beforeMatches = matches.filter((m) => m.id !== match.id)
      const before = computeAll(players, beforeMatches)
      const after = computeAll(players, [...beforeMatches, match])
      const ids = [...match.teamA, ...match.teamB]
      setDeltas(
        ids.map((pid) => ({
          name: players.find((p) => p.id === pid)?.name ?? '?',
          delta: after.stats[pid].points - before.stats[pid].points,
          points: after.stats[pid].points,
        })),
      )

      await saveMatch(match)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar')
      setDeltas(null)
    } finally {
      setSaving(false)
    }
  }

  if (deltas) {
    return (
      <div>
        <h1 style={{ marginTop: 12 }}>¡Partido guardado! 🎾</h1>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Movimiento de puntos</h2>
          {deltas.map((d) => (
            <div key={d.name} className="row spread" style={{ padding: '6px 0' }}>
              <span style={{ fontWeight: 650 }}>{d.name}</span>
              <span>
                <span className={d.delta >= 0 ? 'trend-up' : 'trend-down'} style={{ fontSize: 14 }}>
                  {d.delta >= 0 ? '▲' : '▼'} {Math.abs(d.delta)}
                </span>
                <span className="rank-points" style={{ fontSize: 15, marginLeft: 10 }}>
                  {d.points}
                </span>
              </span>
            </div>
          ))}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="primary" style={{ flex: 1 }} onClick={() => navigate('/ranking')}>
            Ver ranking
          </button>
          <button
            style={{ flex: 1 }}
            onClick={() => {
              setDeltas(null)
              if (editing) navigate('/partidos')
              setSlots({ a1: '', a2: '', b1: '', b2: '' })
              setSets(emptySets())
              setNotes('')
            }}
          >
            Cargar otro
          </button>
        </div>
      </div>
    )
  }

  const playerSelect = (slot: Slot, label: string) => (
    <label className="field" style={{ flex: 1, marginBottom: 8 }}>
      <span>{label}</span>
      <select value={slots[slot]} onChange={(e) => setSlot(slot, e.target.value)}>
        <option value="">—</option>
        {selectable
          .filter((p) => p.id === slots[slot] || !chosen.includes(p.id))
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </select>
    </label>
  )

  return (
    <div>
      {editing && <h2 style={{ marginTop: 12 }}>Editando partido</h2>}
      {prefill && <p className="tiny">🎾 Prellenado con los 4 de la fecha del abono — acomodá las parejas como jugaron.</p>}
      {players.filter((p) => p.active).length < 4 ? (
        <div className="empty">
          <div className="big">👥</div>
          <p>Necesitás al menos 4 jugadores dados de alta.</p>
        </div>
      ) : (
        <>
          <label className="field">
            <span>Fecha</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} max={today()} />
          </label>

          <h2>
            <span className="dot dot-a" style={{ marginRight: 6 }} />
            Pareja A
          </h2>
          <div className="row" style={{ gap: 8 }}>
            {playerSelect('a1', 'Jugador 1')}
            {playerSelect('a2', 'Jugador 2')}
          </div>

          <h2>
            <span className="dot dot-b" style={{ marginRight: 6 }} />
            Pareja B
          </h2>
          <div className="row" style={{ gap: 8 }}>
            {playerSelect('b1', 'Jugador 1')}
            {playerSelect('b2', 'Jugador 2')}
          </div>

          <h2>Sets (games de cada pareja)</h2>
          {sets.map((s, i) => (
            <div className="set-row" key={i}>
              <span className="tiny">Set {i + 1}</span>
              <input
                ref={(el) => {
                  scoreRefs.current[i * 2] = el
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                placeholder="–"
                value={s.a ?? ''}
                aria-label={`Games pareja A set ${i + 1}`}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setScore(i, 'a', e.target.value)}
              />
              <span className="tiny" style={{ textAlign: 'center' }}>
                –
              </span>
              <input
                ref={(el) => {
                  scoreRefs.current[i * 2 + 1] = el
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                placeholder="–"
                value={s.b ?? ''}
                aria-label={`Games pareja B set ${i + 1}`}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setScore(i, 'b', e.target.value)}
              />
              <button
                className="small ghost"
                aria-label="Quitar set"
                disabled={sets.length === 1}
                onClick={() => setSets((prev) => prev.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
          ))}
          <button className="small" onClick={() => setSets((prev) => [...prev, { a: null, b: null }])}>
            + Set
          </button>

          {completeSets.length > 0 && !validation && (
            <p className="muted" style={{ marginTop: 10 }}>
              Resultado:{' '}
              {matchWinner(completeSets) === 'A'
                ? 'gana Pareja A'
                : matchWinner(completeSets) === 'B'
                  ? 'gana Pareja B'
                  : 'empate en sets'}
            </p>
          )}

          <label className="field" style={{ marginTop: 10 }}>
            <span>Notas (opcional)</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Cancha, torneo, lo que quieras" />
          </label>

          {warning && <div className="card tiny" style={{ borderColor: 'rgba(245,200,76,.4)' }}>⚠️ {warning}</div>}
          {error && <div className="card tiny" style={{ borderColor: 'rgba(255,122,122,.4)' }}>❌ {error}</div>}

          <button className="primary" style={{ width: '100%', marginTop: 6 }} disabled={!!validation || saving} onClick={save}>
            {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar partido'}
          </button>
          {validation && <p className="tiny" style={{ textAlign: 'center' }}>{validation}</p>}
        </>
      )}
    </div>
  )
}
