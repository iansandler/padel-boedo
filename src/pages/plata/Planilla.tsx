import { fmtShort } from '../../lib/format'
import type { Planilla as PlanillaData, SheetColumn } from '../../lib/pozo'
import '../../styles/planilla.css'

// La planilla del grupo, como el Excel: una fila por persona, una columna por
// jueves, lo que puso y el saldo. Se desliza de costado; el nombre queda fijo.

/** "14.400" / "−14.400" (sin $: en una tabla angosta el signo de pesos es ruido) */
function plain(n: number): string {
  const v = Math.round(n)
  if (v === 0) return '0'
  const abs = Math.abs(v).toLocaleString('es-AR')
  return v < 0 ? `−${abs}` : abs
}

function columnNote(c: SheetColumn): string {
  switch (c.kind) {
    case 'lluvia':
      return 'no se jugó'
    case 'aparte':
      return 'otra cancha'
    case 'perdido':
      return 'turno perdido'
    case 'sin_pagar':
      return 'falta cargar'
    case 'futura':
      return c.covered ? 'ya pago' : 'a pagar'
    default:
      return ''
  }
}

export function Planilla({
  data,
  name,
  me,
  isMember,
}: {
  data: PlanillaData
  name: (pid: string) => string
  me: string | null
  isMember: (pid: string) => boolean
}) {
  const { columns, rows, totals } = data
  const showHolds = rows.some((r) => r.holds !== 0)
  const showAdjusted = rows.some((r) => r.adjusted !== 0)
  const sorted = [...rows].sort(
    (a, b) =>
      Number(isMember(b.playerId)) - Number(isMember(a.playerId)) ||
      name(a.playerId).localeCompare(name(b.playerId), 'es'),
  )
  const { hasEarlier } = data
  const lastPool = columns.length > 0 ? columns[columns.length - 1].poolAfter : totals.charged
  const charged = (c: SheetColumn) => c.kind === 'noche' || c.kind === 'perdido'

  return (
    <div className="planilla" role="region" aria-label="Planilla de la plata" tabIndex={0}>
      <table className="planilla__table num">
        <thead>
          <tr>
            <th scope="col" className="planilla__who">
              <span className="sr-only">Quién</span>
            </th>
            <th scope="col">Puso</th>
            {showHolds && <th scope="col">Cobró</th>}
            {showAdjusted && <th scope="col">Ajuste</th>}
            {hasEarlier && <th scope="col">Antes</th>}
            {columns.map((c) => (
              <th key={c.event.id} scope="col" className={charged(c) ? undefined : 'planilla__off'}>
                {fmtShort(c.date)}
                {columnNote(c) && <span className="planilla__note">{columnNote(c)}</span>}
              </th>
            ))}
            <th scope="col" className="planilla__saldo">
              Saldo
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const bal = Math.round(r.balance)
            return (
              <tr key={r.playerId} className={r.playerId === me ? 'planilla__me' : undefined}>
                <th scope="row" className="planilla__who">
                  {name(r.playerId)}
                </th>
                <td>{r.put !== 0 ? plain(r.put) : '–'}</td>
                {showHolds && <td>{r.holds !== 0 ? plain(-r.holds) : ''}</td>}
                {showAdjusted && <td>{r.adjusted !== 0 ? plain(r.adjusted) : ''}</td>}
                {hasEarlier && <td>{Math.abs(r.earlier) >= 1 ? plain(r.earlier) : ''}</td>}
                {r.cells.map((v, i) => (
                  <td key={columns[i].event.id} className={charged(columns[i]) ? undefined : 'planilla__off'}>
                    {v == null ? '' : plain(v)}
                  </td>
                ))}
                <td className={`planilla__saldo${bal > 0 ? ' t-positive' : bal < 0 ? ' t-negative' : ''}`}>{plain(bal)}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="planilla__who">
              Suma
            </th>
            <td>{plain(totals.put)}</td>
            {showHolds && <td>{plain(-totals.holds)}</td>}
            {showAdjusted && <td>{plain(totals.adjusted)}</td>}
            {hasEarlier && <td>{plain(totals.earlier)}</td>}
            {columns.map((c) => (
              <td key={c.event.id} className={charged(c) ? undefined : 'planilla__off'}>
                {charged(c) ? plain(-c.each * c.players.length) : ''}
              </td>
            ))}
            <td className="planilla__saldo">{plain(totals.balance)}</td>
          </tr>
          <tr>
            <th scope="row" className="planilla__who">
              Pozo
            </th>
            <td />
            {showHolds && <td />}
            {showAdjusted && <td />}
            {hasEarlier && <td />}
            {columns.map((c) => (
              <td key={c.event.id} className={charged(c) ? undefined : 'planilla__off'}>
                {plain(c.poolAfter)}
              </td>
            ))}
            <td className="planilla__saldo">{plain(lastPool)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
