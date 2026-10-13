import { ChevronLeft, ChevronRight, Settings2, Share2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { shiftMonth, todayAR } from '../lib/dates'
import { fmtMonth, money, monthName } from '../lib/format'
import { shareText } from '../lib/share'
import { monthOf } from '../lib/types'
import { useAction } from '../lib/useAction'
import {
  Avatar,
  Button,
  Card,
  DateTile,
  EmptyState,
  IconButton,
  ListRow,
  Notice,
  PageHeader,
  Section,
  Status,
  useToast,
} from '../ui'
import { BalanceAmount } from './plata/Balance'
import { BulkPaymentSheet } from './plata/BulkPaymentSheet'
import { ConfigSheet } from './plata/ConfigSheet'
import { CreditSheet } from './plata/CreditSheet'
import { MovementsSheet } from './plata/MovementsSheet'
import {
  defaultMonth,
  monthStatus,
  paymentsMessage,
  signedMoney,
  usePlataModel,
  type ConfigDraft,
  type PlataModel,
} from './plata/model'
import { PaymentSheet } from './plata/PaymentSheet'
import { PlayerSheet } from './plata/PlayerSheet'
import '../styles/plata.css'

type SheetState =
  | { kind: 'pay'; pid: string; back?: SheetState }
  | { kind: 'bulk' }
  | { kind: 'player'; pid: string }
  | { kind: 'movs' }
  | { kind: 'config'; draft?: ConfigDraft }
  | { kind: 'credit'; eventId: string }

/** abonados que tenían algo que poner este mes, y cuántos ya lo pusieron */
function monthPayers(m: PlataModel) {
  const members = (m.abonoMonth?.memberIds ?? []).filter((pid) => Math.round(m.aporte(pid) ?? 0) > 0 || m.paid(pid) > 0)
  const missing = members.filter((pid) => m.toPay(pid) > 0).sort((a, b) => m.name(a).localeCompare(m.name(b), 'es'))
  return { total: members.length, paid: members.length - missing.length, missing }
}

/** "Saldo: debés $8.000" chiquito (solo si hay algo) */
function BalanceLine({ value }: { value: number }) {
  const v = Math.round(value)
  if (Math.abs(v) < 100) return null
  return <p className="t-footnote num">{v > 0 ? `Tenés ${money(v)} a favor` : `Debés ${money(-v)} de antes`}</p>
}

export function PlataPage() {
  const data = useData()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { show } = useToast()
  const { run, busy } = useAction()
  const { players, events, myPlayerId: me } = data
  const today = todayAR()

  // El mes que importa es el del PRÓXIMO jueves de abono: a fin de mes ya se
  // arma (y se paga) el que viene. Los otros, navegables con las flechas.
  const base = useMemo(() => defaultMonth(events, today), [events, today])
  const [picked, setPicked] = useState<string | null>(() => {
    const mes = params.get('mes')
    return mes && /^\d{4}-\d{2}$/.test(mes) ? mes : null
  })
  const month = picked ?? base
  const m = usePlataModel(month)
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const close = () => setSheet(null)

  const monthLabel = monthName(month)
  const prevLabel = monthName(m.prev)

  // llegar con ?config=copiar abre "Configurar" ya con lo del mes anterior
  const configParam = params.get('config')
  useEffect(() => {
    if (!configParam) return
    setSheet({ kind: 'config', draft: configParam === 'copiar' ? (m.copyDraft ?? undefined) : undefined })
    setParams((p) => {
      p.delete('config')
      return p
    }, { replace: true })
  }, [configParam, m.copyDraft, setParams])

  const header = (
    <PageHeader
      title="Plata"
      subtitle={
        <div className="plata-month">
          <IconButton icon={ChevronLeft} label="Mes anterior" size={20} onClick={() => setPicked(shiftMonth(month, -1))} />
          <span className="plata-month__label" aria-live="polite">
            {fmtMonth(month)}
          </span>
          <IconButton icon={ChevronRight} label="Mes siguiente" size={20} onClick={() => setPicked(shiftMonth(month, 1))} />
        </div>
      }
      actions={
        players.length > 0 && (
          <IconButton icon={Settings2} label="Configurar mes" onClick={() => setSheet({ kind: 'config' })} />
        )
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

  const copyDraft = m.copyDraft
  const pct = m.target > 0 ? Math.min(100, (m.pool.cobrado / m.target) * 100) : 0
  const creditEvent = sheet?.kind === 'credit' ? events.find((e) => e.id === sheet.eventId) : undefined
  const payers = monthPayers(m)

  // lo que me falta poner: abonado = mi parte del mes; invitado = lo que debo
  const status = me ? monthStatus(m, me) : null
  const myDue = status?.kind === 'due' ? status.amount : 0

  // "Ya pagué": un toque, con deshacer
  const quickPay = () => {
    if (!me || myDue <= 0) return
    void run(async () => {
      const ids = await data.registerPayments([{ playerId: me, amount: myDue }], month)
      show(`Pago de ${money(myDue)} registrado`, {
        action: { label: 'Deshacer', onClick: () => void run(() => data.removeLedgerEntries(ids), 'Pago borrado') },
      })
    })
  }

  const share = async () => {
    const r = await shareText(paymentsMessage(m, payers.missing, payers.total))
    if (r === 'copied') show('Copiado para pegar en WhatsApp')
  }

  return (
    <main className="page">
      {header}

      {/* tu cuenta: una sola cifra, la que importa */}
      {me && status && (
        <Card hero>
          <div className="stack stack--sm">
            <span className="t-label">{month === base ? 'Tu cuenta' : `Tu cuenta · ${monthLabel}`}</span>
            {status.kind === 'due' && (
              <>
                <div className="plata-due">
                  <span className="plata-due__caption">{status.caption}</span>
                  <span className="t-display num">{money(status.amount)}</span>
                </div>
                <p className="t-footnote num">{status.detail}</p>
              </>
            )}
            {status.kind === 'paid' && (
              <>
                <div className="plata-due">
                  <span className="plata-due__caption t-positive">{monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)} pagado</span>
                  <span className="t-display">Al día</span>
                </div>
                <p className="t-footnote num">
                  {status.detail}
                  {status.extra && ` · ${status.extra}`}
                </p>
              </>
            )}
            {status.kind === 'unset' && (
              <>
                <span className="t-title-3">{status.title}</span>
                <BalanceLine value={m.balance(me)} />
              </>
            )}
            {status.kind === 'balance' && <BalanceAmount value={m.balance(me)} self />}
          </div>
          {status.kind === 'due' ? (
            <div className="row row--sm">
              <Button variant="primary" size="lg" className="grow" loading={busy} onClick={quickPay}>
                Ya pagué
              </Button>
              <Button size="lg" onClick={() => setSheet({ kind: 'pay', pid: me })}>
                Otro monto
              </Button>
            </div>
          ) : (
            <Button variant="subtle" size="sm" className="plata-self-pay" onClick={() => setSheet({ kind: 'pay', pid: me })}>
              Registrar un pago
            </Button>
          )}
        </Card>
      )}

      {/* el mes: quién pagó, y registrar los pagos de todos de una */}
      {m.configured ? (
        <Section title="El mes">
          <Card>
            <div className="stack">
              {/* quién falta lo dice la lista de abajo: acá, el avance y el contexto */}
              <div className="stack stack--sm">
                <div className="row spread">
                  <span className="t-title-3">
                    {payers.total === 0
                      ? 'Pagado'
                      : payers.missing.length === 0
                        ? 'Pagaron todos'
                        : `Pagaron ${payers.paid} de ${payers.total}`}
                  </span>
                  {payers.total > 0 && (
                    <IconButton
                      icon={Share2}
                      label="Compartir quién falta pagar"
                      className="plata-month-card__share"
                      onClick={() => void share()}
                    />
                  )}
                </div>
                <div
                  className="progress"
                  role="progressbar"
                  aria-label="Pagado"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pct)}
                >
                  <div style={{ width: `${pct}%` }} />
                </div>
                <p className="t-footnote num">
                  {money(m.pool.cobrado)} de {money(m.target)} · {m.nights} jueves · {money(m.price)} por noche
                  {m.credit > 0 && ` · ${money(m.credit)} a favor`}
                </p>
              </div>
              {payers.missing.length > 0 && (
                <Button
                  variant={myDue > 0 ? 'secondary' : 'primary'}
                  block
                  onClick={() => setSheet({ kind: 'bulk' })}
                >
                  Registrar pagos
                </Button>
              )}
              {m.prevCredit > 0 && (
                <p className="t-footnote">
                  El club cobra <span className="num">{money(m.target)}</span>:{' '}
                  <span className="num">{money(m.prevCredit)}</span> quedaron a favor de {prevLabel}.
                </p>
              )}
            </div>
          </Card>
        </Section>
      ) : (
        <Notice>
          <div className="stack stack--sm">
            <span className="t-strong">Falta configurar {monthLabel}</span>
            <div className="row row--sm row--wrap">
              {copyDraft ? (
                <>
                  <Button size="sm" variant="primary" onClick={() => setSheet({ kind: 'config', draft: copyDraft })}>
                    Igual que {prevLabel}
                  </Button>
                  <Button variant="subtle" size="sm" onClick={() => setSheet({ kind: 'config' })}>
                    Configurar
                  </Button>
                </>
              ) : (
                <Button size="sm" onClick={() => setSheet({ kind: 'config' })}>
                  Configurar
                </Button>
              )}
            </div>
          </div>
        </Notice>
      )}

      {/* turnos a favor */}
      {m.pending.length > 0 && (
        <Section title="Turnos a favor">
          <Card flush>
            <div className="list">
              {m.pending.map((e) => (
                <ListRow
                  key={e.id}
                  avatar
                  leading={<DateTile date={e.date} />}
                  title={
                    <>
                      <span className="sr-only">{`${Number(e.date.slice(8))} de ${monthName(monthOf(e.date))}: `}</span>
                      {e.venue || 'Suspendida'}
                    </>
                  }
                  subtitle={`Se descuenta en ${monthName(m.next)}`}
                  trailing={<span className="plata-amount num t-positive">{money(m.price)}</span>}
                  chevron
                  onClick={() => setSheet({ kind: 'credit', eventId: e.id })}
                />
              ))}
            </div>
          </Card>
        </Section>
      )}

      {/* jugadores */}
      <Section
        title="Jugadores"
        action={
          m.monthLedger.length > 0 && (
            <Button variant="tertiary" size="sm" onClick={() => setSheet({ kind: 'movs' })}>
              Movimientos · {m.monthLedger.length}
            </Button>
          )
        }
      >
        {m.rowIds.length > 0 ? (
          <Card flush>
            <div className="list">
              {m.rowIds.map((pid) => {
                // abonado: su parte (si el mes tiene precio); invitado: lo que debe
                const member = m.isMember(pid)
                const due = member ? (m.configured ? m.toPay(pid) : 0) : m.toPay(pid)
                const guest = Boolean(m.abonoMonth) && !member
                const bal = Math.round(m.balance(pid))
                // a la derecha siempre plata; abajo, siempre el estado
                return (
                  <ListRow
                    key={pid}
                    avatar
                    me={pid === me}
                    leading={<Avatar id={pid} name={m.name(pid)} me={pid === me} />}
                    title={m.name(pid)}
                    subtitle={
                      due > 0 ? (
                        <Status tone="warning">{member ? 'Falta poner' : guest ? 'Invitado · debe' : 'Debe'}</Status>
                      ) : (
                        [guest && 'Invitado', bal >= 100 ? 'A favor' : 'Al día'].filter(Boolean).join(' · ')
                      )
                    }
                    trailing={
                      due > 0 ? (
                        <span className="plata-amount num">{money(due)}</span>
                      ) : bal >= 100 ? (
                        <span className="plata-amount num t-positive">{signedMoney(bal)}</span>
                      ) : undefined
                    }
                    onClick={() => setSheet({ kind: 'player', pid })}
                  />
                )
              })}
            </div>
          </Card>
        ) : (
          <p className="t-footnote plata-empty">Nada en {monthLabel} todavía</p>
        )}
      </Section>

      {/* paneles */}
      {sheet?.kind === 'pay' && (
        <PaymentSheet
          model={m}
          initialPid={sheet.pid}
          onClose={() => setSheet(sheet.back ?? null)}
          onSaved={() => setSheet(sheet.back ?? null)}
        />
      )}
      {sheet?.kind === 'bulk' && <BulkPaymentSheet model={m} onClose={close} />}
      {sheet?.kind === 'player' && (
        <PlayerSheet
          model={m}
          pid={sheet.pid}
          onClose={close}
          onPay={() => setSheet({ kind: 'pay', pid: sheet.pid, back: sheet })}
        />
      )}
      {sheet?.kind === 'movs' && <MovementsSheet model={m} onClose={close} />}
      {sheet?.kind === 'config' && (
        <ConfigSheet
          model={m}
          draft={sheet.draft}
          onClose={close}
          onSaved={(first) => setSheet(first ? { kind: 'bulk' } : null)}
        />
      )}
      {creditEvent && <CreditSheet model={m} event={creditEvent} onClose={close} />}
    </main>
  )
}
