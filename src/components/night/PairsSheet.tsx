import { useData } from '../../context/DataContext'
import type { Pair } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Button, Option, Options, Sheet } from '../../ui'
import { MatchOptionCard } from '../MatchOptionCard'
import { calibratingNote, pairOptions, teamName, type NightInfo } from './useNight'

// Elegir las parejas de la noche: las 3 formas posibles, la más pareja primero.

export function PairsSheet({ night, open, onClose }: { night: NightInfo; open: boolean; onClose: () => void }) {
  const data = useData()
  const { run, busy } = useAction()
  // los 4 que ocupan los lugares (en una noche ya cerrada, los que jugaron)
  const options = pairOptions(night.roster, data.computed)
  // el % sale de los puntos: con pocos partidos es aproximado (se nombra a quién)
  const calibrating = options.length > 0 ? calibratingNote(night.roster, data.computed, night.names) : null
  const fixed = night.lineup.pairsIn.length === 2 ? (night.lineup.pairsIn as [Pair, Pair]) : null

  const choose = (pairs: [Pair, Pair]) =>
    run(async () => {
      await data.patchEvent(night.event.id, { pairs })
      onClose()
    }, 'Parejas listas')

  // volver atrás: la noche queda sin parejas elegidas, como antes de tocar
  const clear = () =>
    run(async () => {
      await data.patchEvent(night.event.id, { pairs: [] })
      onClose()
    }, 'Sin parejas por ahora')

  const current = night.pairs ? night.pairs.map((p) => [...p].sort().join('|')).sort().join('/') : ''
  const keyOf = (a: Pair, b: Pair) => [[...a].sort().join('|'), [...b].sort().join('|')].sort().join('/')
  // tocar la que ya está elegida la saca
  const toggle = (a: Pair, b: Pair) => (keyOf(a, b) === current ? clear() : choose([a, b]))

  return (
    <Sheet open={open} onClose={onClose} title="Parejas">
      <div className="stack">
        <div className="t-footnote">
          Tocá una para elegirla{current && ' (tocá la elegida para sacarla)'} · el % es la chance de ganar
        </div>
        {fixed && (
          <Options>
            <Option
              title="Parejas fijas del mes"
              subtitle={`${teamName(fixed[0], night.names)} vs ${teamName(fixed[1], night.names)}`}
              disabled={busy}
              onClick={() => choose(fixed)}
            />
          </Options>
        )}
        {options.map((opt, i) => (
          <div
            key={i}
            role="button"
            tabIndex={0}
            className="pairs-option"
            aria-disabled={busy}
            aria-pressed={keyOf(opt.teamA, opt.teamB) === current}
            onClick={() => !busy && toggle(opt.teamA, opt.teamB)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !busy) {
                e.preventDefault()
                toggle(opt.teamA, opt.teamB)
              }
            }}
          >
            <MatchOptionCard option={opt} names={night.names} highlight={i === 0} />
          </div>
        ))}
        {calibrating && <div className="t-footnote">{calibrating}</div>}
        {current && (
          <Button variant="subtle" block disabled={busy} onClick={() => void clear()}>
            Sin parejas por ahora
          </Button>
        )}
      </div>
    </Sheet>
  )
}
