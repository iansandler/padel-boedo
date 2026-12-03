import { X } from 'lucide-react'
import { useState } from 'react'
import { useData } from '../../context/DataContext'
import { monthName } from '../../lib/format'
import type { Pair } from '../../lib/types'
import { Button, Chip, IconButton, ListRow, Sheet, Switch } from '../../ui'
import { nextAbonoMonth } from '../../lib/pozo'
import { byName, type PlataView } from './usePlata'
import { useSheetAction } from './useSheetAction'

// Quiénes son abonados (tienen prioridad el lunes y ponen para el abono) y,
// si el grupo quiere, las parejas fijas del mes. La lista de abonados queda
// hasta que alguien la cambie: no hay que cargarla cada mes.

export function MembersSheet({ view, onClose }: { view: PlataView; onClose: () => void }) {
  const data = useData()
  const { go, busy, error } = useSheetAction()
  const month = nextAbonoMonth(data.events, view.today)
  const savedPairs = data.abonoMonths.find((m) => m.month === month)?.pairs ?? []
  const [members, setMembers] = useState<string[]>(view.members)
  const [fixed, setFixed] = useState(savedPairs.length > 0)
  const [pairs, setPairs] = useState<Pair[]>(savedPairs)
  const [pick, setPick] = useState<string | null>(null)
  const sort = byName(view)

  // jugadores activos + los abonados de siempre; fija mientras el panel está
  // abierto (los chips no saltan de lugar al tocar)
  const [candidates] = useState(() => {
    const ids = new Set<string>(view.members)
    for (const p of data.players) if (p.active) ids.add(p.id)
    return [...ids].sort(sort)
  })

  const toggleMember = (pid: string) => {
    const next = members.includes(pid) ? members.filter((x) => x !== pid) : [...members, pid]
    setMembers(next)
    // si sale un abonado, sus parejas fijas dejan de valer
    setPairs((ps) => ps.filter((p) => p.every((id) => next.includes(id))))
    if (pick && !next.includes(pick)) setPick(null)
  }

  const paired = new Set(pairs.flat())
  const free = members.filter((id) => !paired.has(id)).sort(sort)
  const showPairs = members.length >= 4

  const tapFree = (pid: string) => {
    if (pick === pid) return setPick(null)
    if (!pick) return setPick(pid)
    setPairs([...pairs, [pick, pid]])
    setPick(null)
  }

  const save = async () => {
    if (await go(() => data.saveMembers(members, fixed && showPairs ? pairs : []), 'Abonados guardados')) onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Abonados"
      footer={
        <>
          {error && (
            <p className="t-footnote t-negative t-center" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" block loading={busy} disabled={busy || members.length === 0} onClick={save}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="stack stack--sm">
        <div className="field">
          <span className="field__label num">Abonados · {members.length}</span>
          <div className="chips">
            {candidates.map((id) => (
              <Chip key={id} selected={members.includes(id)} onClick={() => toggleMember(id)}>
                {view.name(id)}
              </Chip>
            ))}
          </div>
        </div>
        <p className="t-footnote">Tienen prioridad para anotarse y ponen la plata del abono. Los demás son invitados: pagan la noche que juegan.</p>
      </div>

      {showPairs && (
        <div className="stack stack--sm">
          <Switch
            checked={fixed}
            onChange={(on) => {
              setFixed(on)
              if (!on) setPick(null)
            }}
          >
            <span className="t-strong">Parejas fijas en {monthName(month)}</span>
            <div className="t-footnote">Se anotan y entran de a dos</div>
          </Switch>
          {fixed && pairs.length > 0 && (
            <div className="plata-box">
              <div className="list">
                {pairs.map((p, i) => (
                  <ListRow
                    key={p.join('|')}
                    title={`${view.name(p[0])} y ${view.name(p[1])}`}
                    trailing={
                      <IconButton
                        icon={X}
                        label="Deshacer pareja"
                        size={18}
                        className="plata-row-action"
                        onClick={() => setPairs(pairs.filter((_, j) => j !== i))}
                      />
                    }
                  />
                ))}
              </div>
            </div>
          )}
          {fixed && free.length > 0 && (
            <div className="field">
              <span className="field__label">{pick ? `¿Con quién juega ${view.name(pick)}?` : 'Elegí dos para armar una pareja'}</span>
              <div className="chips">
                {free.map((id) => (
                  <Chip key={id} selected={pick === id} onClick={() => tapFree(id)}>
                    {view.name(id)}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}
