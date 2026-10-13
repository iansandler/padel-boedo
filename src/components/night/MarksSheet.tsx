import { useState } from 'react'
import { useData } from '../../context/DataContext'
import { defaultMarks, MARK_LABEL, playedFromMarks, type NightMark } from '../../lib/night'
import { useAction } from '../../lib/useAction'
import { Avatar, Button, Chip, Field, Segmented, Sheet, Switch } from '../../ui'
import type { NightInfo } from './useNight'

// "Quiénes jugaron": cada uno marcado explícitamente. Arranca SIEMPRE de lo
// guardado (corrección) o del cupo (primer cierre): nunca recalcula el cupo.

export function MarksSheet({
  night,
  open,
  onClose,
  startOtherCourt = false,
}: {
  night: NightInfo
  open: boolean
  onClose: () => void
  startOtherCourt?: boolean
}) {
  const data = useData()
  const { run, busy } = useAction()
  const { event, names } = night
  const [initialMarks] = useState(() => defaultMarks(event, night.eventSignups, night.lineup.cupo))
  const [marks, setMarks] = useState<Record<string, NightMark>>(initialMarks)
  const [adding, setAdding] = useState(false)
  const [otherCourt, setOtherCourt] = useState(startOtherCourt || Boolean(event.venue))
  const [venue, setVenue] = useState(event.venue ?? '')

  const ids = Object.keys(marks).sort((a, b) => (names[a] ?? '').localeCompare(names[b] ?? ''))
  const extra = data.players.filter((p) => p.active && !(p.id in marks))
  const playedCount = playedFromMarks(marks).length

  const save = () =>
    run(
      async () => {
        // se respeta lo guardado: un turno perdido no pasa a "a favor" por editar quiénes jugaron
        const opts = otherCourt
          ? { venue: venue.trim() || 'Otra cancha', aFavor: event.turno !== 'perdido' }
          : event.venue
            ? { venue: null }
            : undefined
        await data.finalizeNight(event, marks, opts)
        onClose()
      },
      'Listo, guardado',
    )

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Quiénes jugaron"
      footer={
        <>
          {playedCount > 0 && playedCount !== event.cupos && (
            <div className="t-footnote t-center">
              Marcaste {playedCount} y la cancha es de {event.cupos}
            </div>
          )}
          <Button variant="primary" size="lg" block disabled={playedCount === 0} loading={busy} onClick={save}>
            Guardar · {playedCount} jugaron
          </Button>
        </>
      }
    >
      <div className="stack">
        {ids.map((pid) => {
          // "Se bajó" solo si de verdad se bajó (y no desaparece al tocar otra opción)
          const options: NightMark[] =
            initialMarks[pid] === 'baja'
              ? ['jugo', 'afuera', 'cedio', 'no_show', 'baja']
              : ['jugo', 'afuera', 'cedio', 'no_show', 'nada']
          return (
            <div key={pid} className="stack stack--sm">
              <span className="row row--sm">
                <Avatar id={pid} name={names[pid] ?? '?'} size={28} />
                <span className="t-strong">{names[pid] ?? '?'}</span>
              </span>
              <Segmented
                compact
                label={`Cómo terminó ${names[pid]}`}
                value={marks[pid]}
                onChange={(v) => setMarks((prev) => ({ ...prev, [pid]: v }))}
                options={options.map((m) => ({ value: m, label: MARK_LABEL[m] }))}
              />
            </div>
          )
        })}
        {extra.length > 0 &&
          (adding ? (
            <div className="stack stack--sm">
              <div className="t-footnote">¿Jugó alguien que no estaba anotado?</div>
              <div className="chips">
                {extra.map((p) => (
                  <Chip
                    key={p.id}
                    leading={<Avatar id={p.id} name={p.name} size={28} />}
                    onClick={() => setMarks((prev) => ({ ...prev, [p.id]: 'jugo' }))}
                  >
                    {p.name}
                  </Chip>
                ))}
              </div>
            </div>
          ) : (
            <Button variant="tertiary" onClick={() => setAdding(true)}>
              + Jugó otro
            </Button>
          ))}
      </div>
      <div className="stack stack--sm">
        <Switch checked={otherCourt} onChange={setOtherCourt}>
          <span className="t-strong">Se jugó en otra cancha</span>
          <div className="t-footnote">
            Cada uno pagó aparte · {event.turno === 'perdido' ? 'el turno se perdió' : 'el turno queda a favor'}
          </div>
        </Switch>
        {otherCourt && (
          <Field label="¿Dónde?">
            <input
              className="input"
              value={venue}
              maxLength={40}
              placeholder="La Normanda"
              onChange={(e) => setVenue(e.target.value)}
            />
          </Field>
        )}
      </div>
    </Sheet>
  )
}
