import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { abonoNightsInMonth, aporteSugerido, balances, poolStatus, round2 } from '../lib/money'
import { newId } from '../lib/types'

function currentMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

function fmtMonth(month: string): string {
  const s = new Date(month + '-15T12:00:00').toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function money(n: number): string {
  const v = Object.is(n, -0) ? 0 : n
  const abs = Math.abs(v).toLocaleString('es-AR', { maximumFractionDigits: 0 })
  return v < 0 ? `−$${abs}` : `$${abs}`
}

export function PlataPage() {
  const data = useData()
  const { players, events, abonoMonths, ledger, group } = data
  // El mes que importa es el del PRÓXIMO jueves de abono: a fin de mes ya se
  // está armando (y pagando) el mes que viene. Los anteriores quedan como
  // historia, navegables con las flechas.
  const [month, setMonth] = useState(() => {
    const hoy = new Date().toISOString().slice(0, 10)
    const next = events
      .filter((e) => e.kind === 'abono' && e.status !== 'cancelada' && e.date >= hoy)
      .sort((a, b) => a.date.localeCompare(b.date))[0]
    return next ? next.date.slice(0, 7) : currentMonth()
  })
  const [editingCost, setEditingCost] = useState(false)
  const [costInput, setCostInput] = useState('')
  const [payingId, setPayingId] = useState<string | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [showLedger, setShowLedger] = useState(false)
  const [confirmDeleteMonth, setConfirmDeleteMonth] = useState(false)

  const names = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p.name])), [players])
  const abonoMonth = abonoMonths.find((m) => m.month === month)
  const prevBalances = useMemo(() => balances(ledger, shiftMonth(month, -1)), [ledger, month])
  const totalBalances = useMemo(() => balances(ledger, month), [ledger, month])
  const pool = poolStatus(month, abonoMonth, ledger)
  const aportes = abonoMonth ? aporteSugerido(abonoMonth, prevBalances) : {}
  const nights = abonoNightsInMonth(events, month)

  // filas: abonados del mes + cualquiera con movimientos en el mes
  const rowIds = useMemo(() => {
    const ids = new Set<string>(abonoMonth?.memberIds ?? [])
    for (const e of ledger) if (e.month === month) ids.add(e.playerId)
    return [...ids].sort((a, b) => (names[a] ?? '').localeCompare(names[b] ?? ''))
  }, [abonoMonth, ledger, month, names])

  const monthLedger = ledger
    .filter((e) => e.month === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  const paidInMonth = (pid: string) =>
    round2(ledger.filter((e) => e.month === month && e.playerId === pid && e.amount > 0).reduce((a, e) => a + e.amount, 0))
  const consumedInMonth = (pid: string) =>
    round2(-ledger.filter((e) => e.month === month && e.playerId === pid && e.amount < 0).reduce((a, e) => a + e.amount, 0)) || 0

  const saveCost = async () => {
    const cost = Number(costInput) || 0
    await data.saveAbonoMonth(
      abonoMonth ? { ...abonoMonth, cost } : { id: newId(), month, cost, memberIds: [], pairs: [] },
    )
    setEditingCost(false)
  }

  const toggleMember = async (pid: string) => {
    const m = abonoMonth ?? { id: newId(), month, cost: 0, memberIds: [], pairs: [] }
    const memberIds = m.memberIds.includes(pid)
      ? m.memberIds.filter((x) => x !== pid)
      : [...m.memberIds, pid]
    // si sale un abonado, sus parejas fijas dejan de valer
    const pairs = m.pairs.filter((p) => p.every((id) => memberIds.includes(id)))
    await data.saveAbonoMonth({ ...m, memberIds, pairs })
  }

  const [pairDraft, setPairDraft] = useState<string[]>([])
  const togglePairPick = async (pid: string) => {
    if (!abonoMonth) return
    if (pairDraft.includes(pid)) {
      setPairDraft(pairDraft.filter((x) => x !== pid))
      return
    }
    const next = [...pairDraft, pid]
    if (next.length === 2) {
      await data.saveAbonoMonth({ ...abonoMonth, pairs: [...abonoMonth.pairs, [next[0], next[1]]] })
      setPairDraft([])
    } else {
      setPairDraft(next)
    }
  }
  const removePair = async (idx: number) => {
    if (!abonoMonth) return
    await data.saveAbonoMonth({ ...abonoMonth, pairs: abonoMonth.pairs.filter((_, i) => i !== idx) })
  }

  const registerPay = async (pid: string) => {
    const amount = Number(payAmount)
    if (!amount || amount <= 0) return
    await data.registerPayment(pid, amount, month)
    setPayingId(null)
    setPayAmount('')
  }

  return (
    <main>
      <h1>Plata</h1>

      {/* selector de mes: el actual es el del próximo jueves; el resto, historia */}
      <div className="row spread" style={{ marginBottom: 4 }}>
        <button className="small" onClick={() => setMonth(shiftMonth(month, -1))}>
          ←
        </button>
        <span style={{ fontWeight: 700 }}>{fmtMonth(month)}</span>
        <button className="small" onClick={() => setMonth(shiftMonth(month, 1))}>
          →
        </button>
      </div>
      {month < currentMonth() && (
        <p className="tiny" style={{ textAlign: 'center', marginTop: 0 }}>
          📅 Mes cerrado (historia)
        </p>
      )}

      {/* estado del pozo */}
      <div className="card">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>El pozo del mes</h2>
          {editingCost ? (
            <span className="row" style={{ gap: 6 }}>
              <input
                type="number"
                inputMode="numeric"
                placeholder="Costo del abono"
                value={costInput}
                onChange={(e) => setCostInput(e.target.value)}
                style={{ width: 130 }}
              />
              <button className="small primary" onClick={saveCost}>
                OK
              </button>
            </span>
          ) : (
            <button
              className="small ghost"
              onClick={() => {
                setCostInput(String(abonoMonth?.cost ?? ''))
                setEditingCost(true)
              }}
            >
              {abonoMonth?.cost ? `Abono: ${money(abonoMonth.cost)} ✏️` : '➕ Cargar costo del abono'}
            </button>
          )}
        </div>
        <div className="stat-grid" style={{ marginTop: 10 }}>
          <div className="stat-tile">
            <div className="v">{money(pool.cobrado)}</div>
            <div className="k">Cobrado</div>
          </div>
          <div className="stat-tile">
            <div className="v">{money(pool.consumido)}</div>
            <div className="k">Consumido</div>
          </div>
          <div className="stat-tile">
            <div className="v" style={{ color: pool.saldo >= 0 ? 'var(--accent)' : 'var(--red)' }}>
              {money(pool.saldo)}
            </div>
            <div className="k">Saldo</div>
          </div>
        </div>
        {/* borrar un mes cargado por error: solo admin y solo si no tuvo un peso */}
        {abonoMonth && monthLedger.length === 0 && group?.role === 'admin' && (
          <div style={{ marginTop: 10 }}>
            {confirmDeleteMonth ? (
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="tiny" style={{ flex: 1 }}>
                  ¿Borrar la configuración de {fmtMonth(month)}? No tuvo movimientos.
                </span>
                <button
                  className="small danger"
                  onClick={async () => {
                    await data.deleteAbonoMonth(abonoMonth.id)
                    setConfirmDeleteMonth(false)
                  }}
                >
                  Sí, borrar
                </button>
                <button className="small ghost" onClick={() => setConfirmDeleteMonth(false)}>
                  No
                </button>
              </div>
            ) : (
              <button className="small ghost" onClick={() => setConfirmDeleteMonth(true)}>
                🗑 Borrar este mes
              </button>
            )}
          </div>
        )}
        {abonoMonth && nights > 0 && (
          <p className="tiny" style={{ margin: '8px 0 0' }}>
            {nights} fecha{nights === 1 ? '' : 's'} de abono este mes · la noche cuesta{' '}
            {money(round2(abonoMonth.cost / nights))} · c/jugador {money(round2(abonoMonth.cost / nights / 4))}
          </p>
        )}
      </div>

      {/* abonados del mes */}
      <h2>Abonados de {fmtMonth(month).split(' ')[0]}</h2>
      <div className="card">
        <p className="tiny" style={{ marginTop: 0 }}>
          Tap para sumar/sacar del abono (puede cambiar mes a mes). Los abonados tienen prioridad de cupo y pagan
          el aporte inicial.
        </p>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {players
            .filter((p) => p.active || abonoMonth?.memberIds.includes(p.id))
            .map((p) => (
              <button
                key={p.id}
                className={`small${abonoMonth?.memberIds.includes(p.id) ? ' primary' : ''}`}
                onClick={() => toggleMember(p.id)}
              >
                {p.name}
              </button>
            ))}
        </div>
      </div>

      {/* parejas fijas del mes (idea del grupo: se decide por WhatsApp, acá se configura) */}
      {abonoMonth && abonoMonth.memberIds.length >= 4 && (
        <>
          <h2>Parejas del mes</h2>
          <div className="card">
            {abonoMonth.pairs.length === 0 && pairDraft.length === 0 && (
              <p className="tiny" style={{ marginTop: 0 }}>
                Mes <b>libre</b> (las parejas se eligen cada jueves). Si el grupo decidió jugar con parejas fijas
                este mes, armalas tocando de a dos:
              </p>
            )}
            {abonoMonth.pairs.map((pair, i) => (
              <div className="row spread" key={i} style={{ padding: '4px 0' }}>
                <span style={{ fontWeight: 650 }}>
                  <span className="dot dot-a" style={{ marginRight: 6 }} />
                  {pair.map((id) => names[id] ?? '?').join(' + ')}
                </span>
                <button className="small ghost" aria-label="Deshacer pareja" onClick={() => removePair(i)}>
                  ✕
                </button>
              </div>
            ))}
            {(() => {
              const paired = new Set(abonoMonth.pairs.flat())
              const free = abonoMonth.memberIds.filter((id) => !paired.has(id))
              if (free.length < 2 && pairDraft.length === 0) return null
              return (
                <div style={{ marginTop: 8 }}>
                  {pairDraft.length === 1 && (
                    <p className="tiny">Elegí el compañero de {names[pairDraft[0]] ?? '?'}:</p>
                  )}
                  <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                    {free.map((id) => (
                      <button
                        key={id}
                        className={`small${pairDraft.includes(id) ? ' primary' : ''}`}
                        onClick={() => togglePairPick(id)}
                      >
                        {names[id] ?? '?'}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}
            {abonoMonth.pairs.length > 0 && (
              <p className="tiny" style={{ marginBottom: 0 }}>
                Mes con <b>parejas fijas</b>: el jueves entran las 2 parejas completas que menos jugaron juntas; si
                falta la mitad de una pareja, los sueltos completan por prioridad individual.
              </p>
            )}
          </div>
        </>
      )}

      {/* cuentas por jugador */}
      {rowIds.length > 0 && (
        <>
          <h2>Cuentas</h2>
          <p className="tiny" style={{ marginTop: -4 }}>
            La plata sigue al juego: se paga por noche jugada. El aporte del inicio del mes se ajusta solo con lo
            que arrastrás del mes anterior. <Link to="/prioridad">Más info</Link>.
          </p>
          {rowIds.map((pid) => {
            const bal = totalBalances[pid] ?? 0
            const aporte = aportes[pid]
            const paid = paidInMonth(pid)
            const isMember = abonoMonth?.memberIds.includes(pid)
            return (
              <div className="card" key={pid}>
                <div className="row spread">
                  <span style={{ fontWeight: 650 }}>
                    {names[pid] ?? '?'}
                    {!isMember && (
                      <span className="badge" style={{ marginLeft: 6 }}>
                        invitado
                      </span>
                    )}
                  </span>
                  <span
                    style={{ fontWeight: 800, color: bal >= 0 ? 'var(--accent)' : 'var(--red)' }}
                    title="Balance acumulado"
                  >
                    {bal >= 0 ? '+' : ''}
                    {money(bal)}
                  </span>
                </div>
                <div className="tiny" style={{ marginTop: 4 }}>
                  {isMember && aporte !== undefined && (
                    <>Aporte sugerido: <b>{money(aporte)}</b> · </>
                  )}
                  pagó {money(paid)} · consumió {money(consumedInMonth(pid))} este mes
                </div>
                {payingId === pid ? (
                  <div className="row" style={{ gap: 8, marginTop: 8 }}>
                    <input
                      type="number"
                      inputMode="numeric"
                      placeholder="Monto"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      autoFocus
                    />
                    <button className="small primary" onClick={() => registerPay(pid)}>
                      Registrar
                    </button>
                    <button className="small ghost" onClick={() => setPayingId(null)}>
                      ✕
                    </button>
                  </div>
                ) : (
                  <button
                    className="small"
                    style={{ marginTop: 8 }}
                    onClick={() => {
                      setPayingId(pid)
                      setPayAmount(aporte !== undefined && aporte > paid ? String(round2(aporte - paid)) : '')
                    }}
                  >
                    💵 Registrar pago
                  </button>
                )}
              </div>
            )
          })}
        </>
      )}

      {/* movimientos */}
      {monthLedger.length > 0 && (
        <>
          <h2 onClick={() => setShowLedger(!showLedger)} style={{ cursor: 'pointer' }}>
            Movimientos del mes {showLedger ? '▾' : '▸'}
          </h2>
          {showLedger &&
            monthLedger.map((e) => (
              <div className="card row spread" key={e.id} style={{ padding: '9px 14px' }}>
                <span className="tiny">
                  {new Date(e.date + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} ·{' '}
                  <b style={{ color: 'var(--ink)' }}>{names[e.playerId] ?? '?'}</b> ·{' '}
                  {e.type === 'consumo' ? 'jugó' : e.type}
                  {e.notes ? ` · ${e.notes}` : ''}
                </span>
                <span className="row" style={{ gap: 8 }}>
                  <span style={{ fontWeight: 700, color: e.amount >= 0 ? 'var(--accent)' : 'var(--ink-2)' }}>
                    {e.amount >= 0 ? '+' : ''}
                    {money(e.amount)}
                  </span>
                  {e.type !== 'consumo' && (
                    <button className="small ghost" aria-label="Eliminar" onClick={() => data.removeLedgerEntry(e.id)}>
                      🗑
                    </button>
                  )}
                </span>
              </div>
            ))}
        </>
      )}
    </main>
  )
}
