import { Settings2, Share2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { fmtDayShort, money } from '../lib/format'
import { monthOf } from '../lib/types'
import { shareText } from '../lib/share'
import { useAction } from '../lib/useAction'
import { Avatar, Button, Card, EmptyState, IconButton, ListRow, Notice, PageHeader, Section, Status, useToast } from '../ui'
import { AbonoSheet, type AbonoDraft } from './plata/AbonoSheet'
import { BalanceAmount } from './plata/Balance'
import { BulkPaymentSheet } from './plata/BulkPaymentSheet'
import { MembersSheet } from './plata/MembersSheet'
import { MovementsSheet } from './plata/MovementsSheet'
import { PaymentSheet } from './plata/PaymentSheet'
import { Planilla } from './plata/Planilla'
import { PlayerSheet } from './plata/PlayerSheet'
import { SettleSheet } from './plata/SettleSheet'
import { TransferSheet } from './plata/TransferSheet'
import { chargeLabel, coverageText, paymentsMessage, poolTitle, signedMoney, usePlata, type PlataView } from './plata/usePlata'
import '../styles/plata.css'

type SheetState =
  | { kind: 'pay'; pid: string; back?: SheetState }
  | { kind: 'transfer'; pid: string; to?: string; amount?: number; back?: SheetState }
  | { kind: 'settle' }
  | { kind: 'bulk' }
  | { kind: 'player'; pid: string }
  | { kind: 'movs' }
  | { kind: 'abono'; lotId?: string; draft?: AbonoDraft }
  | { kind: 'members' }

/** por qué mi número es el que es, en una línea */
function accountNote(v: PlataView, pid: string): string {
  const a = v.account(pid)
  const bal = Math.round(a.balance)
  if (a.put === 0 && a.nights === 0 && a.holds === 0 && a.adjusted === 0) return 'Todavía no tenés movimientos.'
  if (bal <= -100) {
    // un invitado no pone para el abono: le paga su noche a alguien
    if (!v.isMember(pid)) return 'Es la noche que jugaste. Pagásela a quien te invitó y queda anotado.'
    const holds = a.holds > 0 ? ` Incluye ${money(a.holds)} que cobraste de otros.` : ''
    return `Jugaste más de lo que pusiste.${holds} Se empareja la próxima vez que haya que pagarle al club: ponés más.`
  }
  if (bal >= 100) return 'Pusiste más de lo que jugaste. La próxima vez que haya que pagarle al club, ponés menos.'
  return 'Pusiste lo mismo que jugaste.'
}

/** por qué me toca poner ese monto */
function dueNote(v: PlataView, pid: string): string {
  const due = v.toPay(pid)
  const others = v.members.filter((id) => id !== pid).map((id) => v.toPay(id))
  const typical = others.length > 0 ? others.reduce((a, b) => a + b, 0) / others.length : due
  const base = `Para ${v.purpose}.`
  // es una sugerencia para quedar parejos: se explica solo si se aparta de lo que ponen los demás
  if (due > typical + 100) return `${base} Ponés más que el resto porque venías jugando más de lo que pusiste.`
  if (due < typical - 100) return `${base} Ponés menos que el resto porque tenías plata a favor.`
  return base
}

const HOW = [
  'El club cobra por turno: una cancha, una noche. Se pagan por adelantado y quedan en el pozo.',
  'Cada noche que se juega en el club gasta un turno. Lo pagan, en partes iguales, los que jugaron.',
  'Si llueve o no se juega, el turno no se pierde: queda para el próximo jueves, aunque sea de otro mes.',
  'Tu saldo es lo que pusiste menos lo que jugaste. Arrastra siempre.',
  'Cuando hay que pagarle al club, la app sugiere cuánto pone cada uno: más el que más jugó, hasta quedar todos parejos.',
  'Un invitado paga la noche que juega, a quien le cobre. Queda anotado.',
]

export function PlataPage() {
  const data = useData()
  const navigate = useNavigate()
  const { show } = useToast()
  const { run, busy } = useAction()
  const v = usePlata()
  const { players, myPlayerId: me } = data
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const close = () => setSheet(null)

  const header = (
    <PageHeader
      title="Plata"
      actions={
        players.length > 0 && <IconButton icon={Settings2} label="Abonados" onClick={() => setSheet({ kind: 'members' })} />
      }
    />
  )

  if (players.length === 0) {
    return (
      <main className="page">
        {header}
        <EmptyState
          title="Todavía no hay jugadores"
          action={
            <Button variant="primary" onClick={() => navigate('/perfil/jugadores')}>
              Agregar jugadores
            </Button>
          }
        />
      </main>
    )
  }

  const { state } = v
  const myDue = me ? v.toPay(me) : 0
  const pendingTotal = v.pending.reduce((t, c) => t + c.amount, 0)
  const collected = Math.max(0, pendingTotal - v.pending.reduce((t, c) => t + c.missing, 0))
  const pct = pendingTotal > 0 ? Math.min(100, (collected / pendingTotal) * 100) : 0
  const cover = coverageText(v.cover)
  const editing = sheet?.kind === 'abono' && sheet.lotId ? state.lots.find((l) => l.id === sheet.lotId) : undefined

  // "Ya pagué": un toque, con deshacer
  const quickPay = () => {
    if (!me || myDue <= 0) return
    void run(async () => {
      const ids = await data.registerPayments([{ playerId: me, amount: myDue }])
      show(`Pago de ${money(myDue)} registrado`, {
        action: { label: 'Deshacer', onClick: () => void run(() => data.removeLedgerEntries(ids), 'Pago borrado') },
      })
    })
  }

  const share = async () => {
    const r = await shareText(paymentsMessage(v))
    if (r === 'copied') show('Copiado para pegar en WhatsApp')
  }

  return (
    <main className="page">
      {header}

      {/* tu cuenta: una sola cifra, la que importa */}
      {me && (
        <Card hero>
          <div className="stack stack--sm">
            <span className="t-label">Tu cuenta</span>
            {myDue > 0 ? (
              <>
                <div className="plata-due">
                  <span className="plata-due__caption">Te toca poner</span>
                  <span className="t-display num">{money(myDue)}</span>
                </div>
                <p className="t-footnote num">{dueNote(v, me)}</p>
              </>
            ) : (
              <>
                <BalanceAmount value={v.balance(me)} self />
                <p className="t-footnote num">{accountNote(v, me)}</p>
              </>
            )}
          </div>
          {myDue > 0 ? (
            <div className="row row--sm">
              <Button variant="primary" size="lg" className="grow" loading={busy} onClick={quickPay}>
                Ya pagué
              </Button>
              <Button size="lg" onClick={() => setSheet({ kind: 'pay', pid: me })}>
                Otro monto
              </Button>
            </div>
          ) : (
            <Button variant="subtle" size="sm" className="plata-self-pay" onClick={() => setSheet({ kind: 'player', pid: me })}>
              Ver mi cuenta
            </Button>
          )}
        </Card>
      )}

      {/* noches jugadas sin turno pago: falta decir cuánto salió la cancha */}
      {state.unpaid.map((n) => (
        <Notice key={n.event.id}>
          <div className="stack stack--sm">
            <span className="t-strong">El {fmtDayShort(n.date).toLowerCase()} se jugó sin turno pago</span>
            <div className="row row--sm row--wrap">
              <Button
                size="sm"
                variant="primary"
                onClick={() => setSheet({ kind: 'abono', draft: { month: monthOf(n.event.date), turns: 1 } })}
              >
                Cargar lo que se pagó
              </Button>
            </div>
          </div>
        </Notice>
      ))}

      {/* el pozo: cuántos turnos pagos quedan, y si hay que juntar plata */}
      <Section title="El pozo">
        <Card>
          <div className="stack">
            <div className="stack stack--sm">
              <div className="row spread">
                <span className="t-title-3">{poolTitle(state.pool.turns)}</span>
                <IconButton
                  icon={Share2}
                  label={v.gap > 0 ? 'Compartir cuánto pone cada uno' : 'Compartir cómo está el pozo'}
                  className="plata-month-card__share"
                  onClick={() => void share()}
                />
              </div>
              {cover && <p className="t-footnote num">{cover}</p>}
            </div>

            {v.gap > 0 && (
              <div className="stack stack--sm">
                <span className="t-strong num">Falta juntar {money(v.gap)}</span>
                <div
                  className="progress"
                  role="progressbar"
                  aria-label="Juntado"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pct)}
                >
                  <div style={{ width: `${pct}%` }} />
                </div>
                <p className="t-footnote num">
                  Para {v.purpose}: {money(collected)} de {money(pendingTotal)}.
                </p>
                <Button variant={myDue > 0 ? 'secondary' : 'primary'} block onClick={() => setSheet({ kind: 'bulk' })}>
                  Registrar pagos
                </Button>
              </div>
            )}
            {state.surplus >= 100 && (
              <p className="t-footnote num">Hay {money(state.surplus)} puestos de más: quedan para la próxima compra.</p>
            )}
            {state.lots.length > 0 && (
              <div className="plata-box">
                <div className="list">
                  {[...state.lots]
                    .reverse()
                    .slice(0, 3)
                    .map((l) => (
                      <ListRow
                        key={l.id}
                        title={chargeLabel(l).replace(/^(el|la) /, '').replace(/^./, (c) => c.toUpperCase())}
                        subtitle={
                          <span className="num">
                            {l.turns} {l.turns === 1 ? 'turno' : 'turnos'} · {l.used === 1 ? '1 jugado' : `${l.used} jugados`} ·{' '}
                            {money(l.price)} la cancha
                          </span>
                        }
                        trailing={<span className="plata-amount num">{money(l.cost)}</span>}
                        chevron
                        onClick={() => setSheet({ kind: 'abono', lotId: l.id })}
                      />
                    ))}
                </div>
              </div>
            )}
            <Button variant={v.gap > 0 ? 'subtle' : 'secondary'} block onClick={() => setSheet({ kind: 'abono' })}>
              Pagamos turnos
            </Button>
          </div>
        </Card>
      </Section>

      {/* cuentas: cada persona, una cifra */}
      <Section
        title="Cuentas"
        action={
          state.ledger.length > 0 && (
            <Button variant="tertiary" size="sm" onClick={() => setSheet({ kind: 'movs' })}>
              Movimientos
            </Button>
          )
        }
      >
        {v.rowIds.length > 0 ? (
          <Card flush>
            <div className="list">
              {v.rowIds.map((pid) => {
                const due = v.toPay(pid)
                const bal = Math.round(v.balance(pid))
                const guest = !v.isMember(pid)
                const self = pid === me
                // a la derecha siempre plata; abajo, siempre el estado
                let status = bal >= 100 ? 'A favor' : 'Al día'
                if (bal <= -100) status = self ? 'Debés' : 'Debe'
                return (
                  <ListRow
                    key={pid}
                    avatar
                    me={self}
                    leading={<Avatar id={pid} name={v.name(pid)} me={self} />}
                    title={v.name(pid)}
                    subtitle={
                      due > 0 ? (
                        <Status tone="warning">{self ? 'Te toca poner' : 'Le toca poner'}</Status>
                      ) : (
                        [guest && 'Invitado', status].filter(Boolean).join(' · ')
                      )
                    }
                    trailing={
                      due > 0 ? (
                        <span className="plata-amount num">{money(due)}</span>
                      ) : bal >= 100 ? (
                        <span className="plata-amount num t-positive">{signedMoney(bal)}</span>
                      ) : bal <= -100 ? (
                        <span className="plata-amount num t-negative">{signedMoney(bal)}</span>
                      ) : undefined
                    }
                    onClick={() => setSheet({ kind: 'player', pid })}
                  />
                )
              })}
            </div>
          </Card>
        ) : (
          <p className="t-footnote plata-empty">Todavía no hay cuentas</p>
        )}
        {/* opcional: saldar ahora en vez de esperar a la próxima compra (solo si no hay nada que juntar) */}
        {v.gap === 0 && v.settle.length > 0 && (
          <Button variant="subtle" block onClick={() => setSheet({ kind: 'settle' })}>
            Emparejar saldos
          </Button>
        )}
      </Section>

      {/* la planilla: todo junto, como en una hoja de cálculo */}
      {v.planilla.columns.length > 0 && (
        <Section title="Planilla">
          <Planilla data={v.planilla} name={v.name} me={me} isMember={v.isMember} />
        </Section>
      )}

      <Section title="Cómo funciona">
        <Card muted>
          <ol className="plata-how">
            {HOW.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </Card>
      </Section>

      {/* paneles */}
      {sheet?.kind === 'pay' && (
        <PaymentSheet
          view={v}
          initialPid={sheet.pid}
          onClose={() => setSheet(sheet.back ?? null)}
          onSaved={() => setSheet(sheet.back ?? null)}
        />
      )}
      {sheet?.kind === 'transfer' && (
        <TransferSheet
          view={v}
          fromPid={sheet.pid}
          toPid={sheet.to}
          amount={sheet.amount}
          onClose={() => setSheet(sheet.back ?? null)}
          onSaved={() => setSheet(sheet.back ?? null)}
        />
      )}
      {sheet?.kind === 'bulk' && <BulkPaymentSheet view={v} onClose={close} />}
      {sheet?.kind === 'player' && (
        <PlayerSheet
          view={v}
          pid={sheet.pid}
          onClose={close}
          onPay={() => setSheet({ kind: 'pay', pid: sheet.pid, back: sheet })}
          onTransfer={() => setSheet({ kind: 'transfer', pid: sheet.pid, back: sheet })}
          onRefund={() =>
            setSheet({
              kind: 'transfer',
              // quien devuelve: yo, salvo que la cuenta sea la mía (ahí se elige)
              pid: me && me !== sheet.pid ? me : (v.rowIds.find((id) => id !== sheet.pid) ?? sheet.pid),
              to: sheet.pid,
              amount: Math.max(0, Math.round(v.balance(sheet.pid))),
              back: sheet,
            })
          }
        />
      )}
      {sheet?.kind === 'movs' && <MovementsSheet view={v} onClose={close} />}
      {sheet?.kind === 'abono' && (
        <AbonoSheet
          key={sheet.lotId ?? 'nueva'}
          view={v}
          lot={editing}
          draft={sheet.draft}
          onClose={close}
          onSaved={(isNew) => setSheet(isNew ? { kind: 'bulk' } : null)}
        />
      )}
      {sheet?.kind === 'members' && <MembersSheet view={v} onClose={close} />}
      {sheet?.kind === 'settle' && <SettleSheet view={v} onClose={close} />}
    </main>
  )
}
