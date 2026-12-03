import { Link } from 'react-router-dom'
import { useData } from '../../context/DataContext'
import { isFreshSignup, leaveNote } from '../../lib/night'
import { AVAILABILITY, dayTierLabel, dropAction } from '../../lib/priority'
import { fmtShort } from '../../lib/format'
import { useAction } from '../../lib/useAction'
import { Button, Card, ListRow, Sheet, Status, useToast } from '../../ui'
import type { NightInfo } from './useNight'

// "¿Por qué está ahí?": los criterios de un jugador, en el orden en que
// deciden, como filas dato/valor (sin prosa ni íconos). Desde acá cualquiera
// saca a otro de la lista ("todo cualquiera": uno registra por todos).
// - Un invitado (suele no tener la app) sale sin que le cuente. Alguien en espera
//   sale como si saliera él (si se anotó el lunes cuenta como afuera: leaveWaitlist).
// - Un abonado que está adentro y avisó por WhatsApp que no viene: se anota
//   la baja que hubiera hecho él, con la misma regla de prioridad (y el costo
//   a la vista antes de tocar). Sin esto, el invitado que lo reemplaza queda
//   en espera y las parejas no se pueden armar hasta después del partido.
//   Recién anotado (alguien lo agregó por error) sale gratis: lo decide signDown.

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function WhySheet({ night, playerId, onClose }: { night: NightInfo; playerId: string | null; onClose: () => void }) {
  const data = useData()
  const { show } = useToast()
  const { run, busy } = useAction()
  if (!playerId) return null
  const s = night.scores[playerId]
  const name = night.names[playerId] ?? '?'
  const inCupo = night.lineup.cupo.indexOf(playerId)
  const inWait = night.lineup.espera.indexOf(playerId)
  // lista abierta (o sin cerrar) y es otro: ¿se lo puede sacar?
  const listed = night.event.status !== 'jugada' && night.event.status !== 'cancelada' && (inCupo >= 0 || inWait >= 0)
  const other = listed && playerId !== data.myPlayerId
  const guest = s?.tierAbonado === 1
  // un abonado adentro: lo que le cuesta la baja (lo mismo que le diría "Me bajo" a él)
  const signup = night.eventSignups.find((x) => x.playerId === playerId)
  // un invitado sale sin que le cuente, salvo que haya vuelto después de
  // bajarse o ceder (lleva la marca): sale como de la espera y recupera eso
  const plainGuest = guest && !(signup?.status === 'anotado' && signup.cancelledAt)
  const action = dropAction(night.lineup, playerId, night.day, night.today)
  const dropCost = (() => {
    if (signup && isFreshSignup(signup, Date.now())) return 'Se anotó recién: no le cambia nada.'
    if (action.kind === 'salir-espera') return ''
    if (action.sameDay) return `Bajarse el mismo día le resta ${-AVAILABILITY.bajaTarde} de prioridad.`
    if (action.kind === 'baja-o-ceder') return `Entra ${night.names[action.firstWaiting] ?? '?'} · su prioridad no cambia.`
    return `Si nadie toma su lugar, le resta ${-AVAILABILITY.bajaTarde} de prioridad.`
  })()

  // salir = sale sin que le cuente (invitado) · espera = sale de la espera como
  // si lo hubiera hecho él · baja = la baja que hubiera hecho él.
  // "Deshacer" lo vuelve a poner donde estaba.
  const remove = (mode: 'salir' | 'espera' | 'baja') =>
    run(async () => {
      const prev = await data.signDown(night.event.id, playerId, mode)
      onClose()
      show(
        `${name} salió de la lista`,
        prev
          ? { action: { label: 'Deshacer', onClick: () => void run(() => data.restoreSignup(prev), 'Listo, como antes') } }
          : {},
      )
    })

  return (
    <Sheet open onClose={onClose} title={name}>
      {s && (
        <div className="stack">
          {inCupo >= 0 ? (
            <Status tone="positive" large>
              Juega · {inCupo + 1}º
            </Status>
          ) : (
            inWait >= 0 && (
              <Status tone="warning" large>
                En espera · {inWait + 1}º
              </Status>
            )
          )}
          <Card flush>
            <div className="list">
              <ListRow
                title="Categoría"
                subtitle={s.tierAbonado === 1 ? 'Entra después de los abonados' : undefined}
                trailing={s.tierAbonado === 1 ? 'Invitado' : 'Abonado'}
              />
              <ListRow title="Se anotó" subtitle="El que se anota antes entra primero" trailing={cap(dayTierLabel(s.dayTier))} />
              <ListRow
                title="Prioridad"
                subtitle={`Últimas ${AVAILABILITY.ventana}: jugó ${s.played}, quedó afuera ${s.out}`}
                trailing={<span className="num t-strong">{s.score}</span>}
              />
              {s.penalty > 0 && (
                <ListRow
                  title="Penalización"
                  subtitle="Por bajarse tarde o faltar"
                  trailing={<span className="num t-negative">−{s.penalty}</span>}
                />
              )}
              <ListRow
                title="Última vez afuera"
                subtitle="Si empatan, entra el más reciente"
                trailing={<span className="num">{s.lastOut ? fmtShort(s.lastOut) : 'Nunca'}</span>}
              />
            </div>
          </Card>
          {other &&
            (guest || inWait >= 0 ? (
              <div className="stack stack--sm">
                <Button variant="danger" block loading={busy} onClick={() => remove(plainGuest ? 'salir' : 'espera')}>
                  Sacar de la lista
                </Button>
                <div className="t-footnote t-center">
                  {plainGuest ? 'Es invitado: no le cambia la prioridad.' : leaveNote(signup, night.event, 'le')}
                </div>
              </div>
            ) : (
              <div className="stack stack--sm">
                <Button variant="danger" block loading={busy} onClick={() => remove('baja')}>
                  Avisó que no viene
                </Button>
                <div className="t-footnote t-center">{dropCost}</div>
              </div>
            ))}
          <Link to="/reglas" className="t-footnote t-center">
            Ver las reglas
          </Link>
        </div>
      )}
    </Sheet>
  )
}
