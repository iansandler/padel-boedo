import { UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MatchOptionCard } from '../components/MatchOptionCard'
import { useData } from '../context/DataContext'
import { suggestFor4, suggestFor8, type CourtMode } from '../lib/matchmaker'
import { Avatar, Button, Chip, EmptyState, Notice, PageHeader, Pill, Section, Segmented } from '../ui'
import { activeByName, nameMap } from './ranking/stats'
import '../styles/ranking.css'

export function ArmarPage() {
  const { players, computed } = useData()
  const navigate = useNavigate()
  const [selected, setSelected] = useState<string[]>([])
  const [mode, setMode] = useState<CourtMode>('parejas')

  const active = useMemo(() => activeByName(players), [players])
  const names = useMemo(() => nameMap(players), [players])

  const options4 = useMemo(
    () => (selected.length === 4 ? suggestFor4(selected, computed.ratings, computed.pairCounts) : null),
    [selected, computed],
  )
  const options8 = useMemo(
    () => (selected.length === 8 ? suggestFor8(selected, computed.ratings, computed.pairCounts, mode) : null),
    [selected, computed, mode],
  )

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const full = selected.length >= 8
  const provisional = selected.some((id) => computed.stats[id]?.calibrating ?? true)
  const n = selected.length

  if (active.length < 4) {
    return (
      <main className="page">
        <PageHeader back="/ranking" title="Armar parejas" />
        <EmptyState
          icon={UserPlus}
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
        title="¿Quiénes juegan?"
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
                leading={<Avatar id={p.id} name={p.name} size={32} />}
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
          Elegí 4 o 8{n > 0 ? ` · ${n} ${n === 1 ? 'elegido' : 'elegidos'}` : ''}
        </p>
      </Section>

      {(options4 || options8) && provisional && (
        <Notice info>Hay jugadores con pocos partidos: el pronóstico es aproximado.</Notice>
      )}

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
            <Section key={i} title={`Opción ${i + 1}`} action={i === 0 && <Pill tone="accent">Recomendada</Pill>}>
              <div className="stack stack--sm">
                <MatchOptionCard option={opt.courts[0]} names={names} title="Cancha 1" />
                <MatchOptionCard option={opt.courts[1]} names={names} title="Cancha 2" />
              </div>
            </Section>
          ))}
        </>
      )}
    </main>
  )
}
