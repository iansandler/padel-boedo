import { ChevronLeft, ChevronRight, Plus, ReceiptText, Settings2, Ticket, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { shiftMonth, todayAR } from '../lib/dates'
import { fmtDay, fmtMonth, money, monthName } from '../lib/format'
import { Avatar, Button, Card, EmptyState, IconButton, ListRow, Notice, PageHeader, Pill, Section, Stat } from '../ui'
import { BalanceAmount, BalanceShort, OweLine } from './plata/Balance'
import { ConfigSheet } from './plata/ConfigSheet'
import { CreditSheet } from './plata/CreditSheet'
import { MovementsSheet } from './plata/MovementsSheet'
import { defaultMonth, oweLine, usePlataModel, type ConfigDraft } from './plata/model'
import { PaymentSheet } from './plata/PaymentSheet'
import { PlayerSheet } from './plata/PlayerSheet'
import '../styles/plata.css'

type SheetState =
  | { kind: 'pay'; pid: string; back?: SheetState }
  | { kind: 'player'; pid: string }
  | { kind: 'movs' }
  | { kind: 'config'; draft?: ConfigDraft }
  | { kind: 'credit'; eventId: string }

export function PlataPage() {
  const data = useData()
  const navigate = useNavigate()
  const { players, events, myPlayerId: me } = data
  const today = todayAR()

  // El mes que importa es el del PRÓXIMO jueves de abono: a fin de mes ya se
  // arma (y se paga) el que viene. Los otros, navegables con las flechas.
  const base = useMemo(() => defaultMonth(events, today), [events, today])
  const [picked, setPicked] = useState<string | null>(null)
  const month = picked ?? base
  const m = usePlataModel(month)
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const close = () => setSheet(null)

  const monthLabel = monthName(month)
  const prevLabel = monthName(m.prev)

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
          icon={Wallet}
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

  return (
    <main className="page">
      {header}

      {/* tu cuenta */}
      {me && (
        <Card hero>
          <div className="stack stack--sm">
            <span className="plata-label">{month === base ? 'Tu cuenta' : `Tu cuenta · ${monthLabel}`}</span>
            <BalanceAmount value={m.balance(me)} self />
            <OweLine owe={oweLine(m, me, true)} />
          </div>
          <Button variant="primary" size="lg" block icon={Plus} onClick={() => setSheet({ kind: 'pay', pid: me })}>
            Registrar pago
          </Button>
        </Card>
      )}

      {/* el mes */}
      {m.configured ? (
        <Section title="El mes">
          <Card>
            <div className="stack">
              <div className="stack stack--sm">
                <div className="row spread">
                  <span className="t-subhead">Pagado</span>
                  <span className="num">
                    <span className="t-strong">{money(m.pool.cobrado)}</span>
                    <span className="t-footnote"> de {money(m.target)}</span>
                  </span>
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
              </div>
              <div className="stat-row">
                <Stat value={m.nights} label="Fechas" />
                <Stat value={money(m.price)} label="La noche" />
                {m.credit > 0 && <Stat value={money(m.credit)} label="A favor" tone="positive" />}
              </div>
              {m.prevCredit > 0 && (
                <Notice info>
                  El club cobra <span className="num">{money(m.target)}</span> ·{' '}
                  <span className="num">{money(m.prevCredit)}</span> a favor de {prevLabel}
                </Notice>
              )}
            </div>
          </Card>
        </Section>
      ) : (
        <Notice>
          <div className="stack stack--sm">
            <span className="t-strong">Falta configurar {monthLabel}</span>
            <div className="row row--sm row--wrap">
              <Button size="sm" onClick={() => setSheet({ kind: 'config' })}>
                Configurar
              </Button>
              {copyDraft && (
                <Button variant="tertiary" size="sm" onClick={() => setSheet({ kind: 'config', draft: copyDraft })}>
                  Copiar de {prevLabel}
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
                  leading={
                    <span className="plata-leading plata-leading--positive">
                      <Ticket size={20} strokeWidth={2} aria-hidden />
                    </span>
                  }
                  title={fmtDay(e.date)}
                  subtitle={`${e.venue || 'Suspendida'} · se descuenta en ${monthName(m.next)}`}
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
      <Section title="Jugadores">
        {m.rowIds.length > 0 ? (
          <Card flush>
            <div className="list">
              {m.rowIds.map((pid) => (
                <ListRow
                  key={pid}
                  avatar
                  me={pid === me}
                  leading={<Avatar id={pid} name={m.name(pid)} me={pid === me} />}
                  title={
                    <>
                      {m.name(pid)}
                      {m.abonoMonth && !m.isMember(pid) && (
                        <span className="plata-tag">
                          <Pill>Invitado</Pill>
                        </span>
                      )}
                    </>
                  }
                  subtitle={
                    <span className="num">
                      Jugó {m.played(pid)} · Pagó {money(m.paid(pid))}
                    </span>
                  }
                  trailing={<BalanceShort value={m.balance(pid)} />}
                  onClick={() => setSheet({ kind: 'player', pid })}
                />
              ))}
            </div>
          </Card>
        ) : (
          <Card muted>
            <EmptyState icon={Wallet} title={`Nada en ${monthLabel} todavía`} />
          </Card>
        )}
      </Section>

      {/* movimientos */}
      {m.monthLedger.length > 0 && (
        <Card flush>
          <ListRow
            avatar
            leading={
              <span className="plata-leading">
                <ReceiptText size={20} strokeWidth={2} aria-hidden />
              </span>
            }
            title="Movimientos"
            subtitle={`${m.monthLedger.length} en ${monthLabel}`}
            chevron
            onClick={() => setSheet({ kind: 'movs' })}
          />
        </Card>
      )}

      {/* paneles */}
      {sheet?.kind === 'pay' && (
        <PaymentSheet
          model={m}
          initialPid={sheet.pid}
          onClose={() => setSheet(sheet.back ?? null)}
          onSaved={() => setSheet(sheet.back ?? null)}
        />
      )}
      {sheet?.kind === 'player' && (
        <PlayerSheet
          model={m}
          pid={sheet.pid}
          onClose={close}
          onPay={() => setSheet({ kind: 'pay', pid: sheet.pid, back: sheet })}
        />
      )}
      {sheet?.kind === 'movs' && <MovementsSheet model={m} onClose={close} />}
      {sheet?.kind === 'config' && <ConfigSheet model={m} draft={sheet.draft} onClose={close} />}
      {creditEvent && <CreditSheet model={m} event={creditEvent} onClose={close} />}
    </main>
  )
}
