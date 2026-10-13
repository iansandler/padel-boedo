import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MatchOptionCard } from '../components/MatchOptionCard'
import { calibratingNote, nightLineup } from '../components/night/useNight'
import { useData } from '../context/DataContext'
import { todayAR } from '../lib/dates'
import { suggestFor4, suggestFor8, type CourtMode } from '../lib/matchmaker'
import { nextNight } from '../lib/night'
import { Button, Chip, EmptyState, PageHeader, Section, Segmented } from '../ui'
import { activeByName, nameMap } from './ranking/stats'
import '../styles/ranking.css'

export function ArmarPage() {
  const data = useData()
  const { players, computed } = data
  const navigate = useNavigate()
  // arranca con los 4 de adentro del próximo jueves (si ya son 4 y siguen activos)
  const [selected, setSelected] = useState<string[]>(() => {
    const next = nextNight(data.events, todayAR())
    if (!next) return []
    const cupo = nightLineup(next, data).lineup.cupo
    const activeIds = new Set(players.filter((p) => p.active).map((p) => p.id))
    return cupo.length === 4 && cupo.every((id) => activeIds.has(id)) ? [...cupo] : []
  })
  const [mode, setMode] = useState<CourtMode>('parejas')

  const active = useMemo(() => activeByName(players), [players])
  const names = useMemo(() => nameMap(players), [players])

  const options4 = useMemo(
    () =>
      selected.length === 4
        ? suggestFor4(selected, computed.ratings, computed.pairCounts, computed.matchupCounts)
        : null,
    [selected, computed],
  )
  const options8 = useMemo(
    () =>
      selected.length === 8
        ? suggestFor8(selected, computed.ratings, computed.pairCounts, mode, 3, computed.matchupCounts)
        : null,
    [selected, computed, mode],
  )

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const full = selected.length >= 8
  // la misma nota que las parejas de la noche (una regla y un texto para las dos pantallas)
  const calibrating = calibratingNote(selected, computed, names)
  const n = selected.length

  if (active.length < 4) {
    return (
      <main className="page">
        <PageHeader back="/ranking" title="Armar parejas" />
        <EmptyState
          title="Faltan jugadores"
          body="Hacen falta al menos 4."
          action={
            <Button variant="primary" onClick={() => navigate('/perfil/jugadores')}>
              Agregar jugadores
            </Button>
          }
        />
      </main>
    )
  }

  return (
    <main className="page">
      <PageHeader back="/ranking" title="Armar parejas" />

      <Section
        title="Jugadores"
        action={
          n > 0 && (
            <Button variant="tertiary" size="sm" onClick={() => setSelected([])}>
              Limpiar
            </Button>
          )
        }
      >
        <div className="chips">
          {active.map((p) => {
            const on = selected.includes(p.id)
            return (
              <Chip
                key={p.id}
                selected={on}
                disabled={!on && full}
                onClick={() => toggle(p.id)}
              >
                <span>
                  {p.name}
                  <span className="rank-chip__pts"> · {computed.stats[p.id]?.points ?? 1000}</span>
                </span>
              </Chip>
            )
          })}
        </div>
        <p className="t-footnote">
          Tocá 4 jugadores (u 8 para dos canchas){n > 0 ? ` · ${n} ${n === 1 ? 'elegido' : 'elegidos'}` : ''}
        </p>
      </Section>

      {options4 && (
        <Section title="Opciones">
          <div className="stack">
            {options4.map((opt, i) => (
              <MatchOptionCard key={i} option={opt} names={names} highlight={i === 0} />
            ))}
          </div>
        </Section>
      )}

      {options8 && (
        <>
          <Segmented<CourtMode>
            label="Cómo armar las canchas"
            options={[
              { value: 'parejas', label: 'Canchas parejas' },
              { value: 'nivel', label: 'Por nivel' },
            ]}
            value={mode}
            onChange={setMode}
          />
          {options8.map((opt, i) => (
            <Section key={i} title={`Opción ${i + 1}`} action={i === 0 && <span className="t-label">Recomendada</span>}>
              <div className="stack stack--sm">
                <MatchOptionCard option={opt.courts[0]} names={names} title="Cancha 1" />
                <MatchOptionCard option={opt.courts[1]} names={names} title="Cancha 2" />
              </div>
            </Section>
          ))}
        </>
      )}

      {/* una sola nota, abajo de las opciones (antes era un aviso arriba que se dejaba de leer) */}
      {(options4 || options8) && calibrating && <p className="t-footnote">{calibrating}</p>}
    </main>
  )
}
