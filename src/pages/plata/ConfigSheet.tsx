import { Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useData } from '../../context/DataContext'
import { money, monthName } from '../../lib/format'
import { newId, type AbonoMonth, type Pair } from '../../lib/types'
import { Avatar, AvatarStack, Button, Chip, Field, IconButton, ListRow, MoneyInput, Sheet, Switch } from '../../ui'
import { byName, type ConfigDraft, type PlataModel } from './model'
import { useSheetAction } from './useSheetAction'

// Precio, abonados y parejas fijas del mes. Se guarda todo junto con
// "Guardar" (nada se guarda al tocar).

export function ConfigSheet({
  model,
  draft,
  onClose,
}: {
  model: PlataModel
  draft?: ConfigDraft
  onClose: () => void
}) {
  const data = useData()
  const { go, busy, error } = useSheetAction()
  const saved = model.abonoMonth
  const init: ConfigDraft = draft ?? {
    cost: saved?.cost || null,
    memberIds: saved?.memberIds ?? [],
    pairs: saved?.pairs ?? [],
  }
  const [cost, setCost] = useState<number | null>(init.cost)
  const [members, setMembers] = useState<string[]>(init.memberIds)
  const [fixed, setFixed] = useState(init.pairs.length > 0)
  const [pairs, setPairs] = useState<Pair[]>(init.pairs)
  const [pick, setPick] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const month = monthName(model.month)
  const sort = byName(model)

  // jugadores activos + los abonados de siempre; fija mientras el panel está
  // abierto (los chips no saltan de lugar al tocar)
  const [candidates] = useState(() => {
    const ids = new Set<string>([...init.memberIds, ...(saved?.memberIds ?? [])])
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

  const priceChanged = (cost ?? 0) !== (saved?.cost ?? 0)
  const perNight = cost && model.nights > 0 ? cost / model.nights : 0
  // borrar solo si el mes no tuvo ningún movimiento (ni pagos ni noches
  // jugadas): sin el mes, los cargos de esas noches desaparecerían
  const canDelete = Boolean(saved) && model.monthLedger.length === 0
  const empty = !saved && !cost && members.length === 0

  const setFixedPairs = (on: boolean) => {
    setFixed(on)
    if (!on) setPick(null)
  }

  const save = async () => {
    setConfirmDelete(false)
    const m: AbonoMonth = {
      id: saved?.id ?? newId(),
      month: model.month,
      cost: cost ?? 0,
      memberIds: members,
      pairs: fixed && showPairs ? pairs : [],
    }
    if (await go(() => data.saveAbonoMonth(m), 'Mes guardado')) onClose()
  }

  const remove = async () => {
    if (!saved) return
    if (await go(() => data.deleteAbonoMonth(saved.id), 'Mes borrado')) onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Configurar ${month}`}
      footer={
        <>
          {error && (
            <p className="t-footnote t-negative t-center" role="alert">
              {error}
            </p>
          )}
          <Button
            variant="primary"
            size="lg"
            block
            loading={busy && !confirmDelete}
            disabled={empty || busy}
            onClick={save}
          >
            Guardar
          </Button>
          {canDelete &&
            (confirmDelete ? (
              <div className="row row--sm">
                <Button variant="danger" className="grow" loading={busy} onClick={remove}>
                  Borrar {month}
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
                  Cancelar
                </Button>
              </div>
            ) : (
              <Button variant="tertiary" icon={Trash2} className="plata-danger-text" onClick={() => setConfirmDelete(true)}>
                Borrar mes
              </Button>
            ))}
        </>
      }
    >
      <div className="stack stack--sm">
        <Field label="Precio del mes">
          <MoneyInput value={cost} onChange={setCost} placeholder="180.000" ariaLabel="Precio del mes" />
        </Field>
        <p className="t-footnote">Precio lleno. Lo a favor ya se descuenta solo.</p>
        {model.nights > 0 && (
          <p className="t-footnote num">
            {model.nights} jueves{perNight > 0 && ` · ${money(perNight)} la noche`}
          </p>
        )}
        {priceChanged && model.hasPlayedNights && saved && (
          <p className="t-footnote t-warning">Cambia lo que paga cada uno este mes.</p>
        )}
      </div>

      <div className="field">
        <span className="field__label num">Abonados · {members.length}</span>
        <div className="chips">
          {candidates.map((id) => (
            <Chip
              key={id}
              selected={members.includes(id)}
              onClick={() => toggleMember(id)}
              leading={<Avatar id={id} name={model.name(id)} size={30} />}
            >
              {model.name(id)}
            </Chip>
          ))}
        </div>
      </div>

      {showPairs && (
        <div className="stack stack--sm">
          <Switch checked={fixed} onChange={setFixedPairs}>
            <span className="t-strong">Parejas fijas</span>
          </Switch>
          {fixed && pairs.length > 0 && (
            <div className="plata-box">
              <div className="list">
                {pairs.map((p, i) => (
                  <ListRow
                    key={p.join('|')}
                    leading={<AvatarStack people={p.map((id) => ({ id, name: model.name(id) }))} />}
                    title={`${model.name(p[0])} y ${model.name(p[1])}`}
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
              <span className="field__label">
                {pick ? `¿Con quién juega ${model.name(pick)}?` : 'Elegí dos para armar una pareja'}
              </span>
              <div className="chips">
                {free.map((id) => (
                  <Chip
                    key={id}
                    selected={pick === id}
                    onClick={() => tapFree(id)}
                    leading={<Avatar id={id} name={model.name(id)} size={30} />}
                  >
                    {model.name(id)}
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
