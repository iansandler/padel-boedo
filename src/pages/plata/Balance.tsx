import { money } from '../../lib/format'

/** "A favor $12.000" · "Debés $8.000" · "Al día", en tamaño grande (el color, solo en la palabra) */
export function BalanceAmount({ value, self }: { value: number; self: boolean }) {
  const v = Math.round(value)
  if (Math.abs(v) < 1) return <div className="t-display">Al día</div>
  return (
    <div className="plata-balance">
      <span className={`plata-balance__word ${v > 0 ? 't-positive' : 't-negative'}`}>
        {v > 0 ? 'A favor' : self ? 'Debés' : 'Debe'}
      </span>
      <span className="t-display num">{money(Math.abs(v))}</span>
    </div>
  )
}
