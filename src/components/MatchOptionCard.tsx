import type { MatchOption } from '../lib/matchmaker'

// Tarjeta de una opción de partido sugerida: parejas, barra de probabilidad
// y datos de contexto (equilibrio, repetición de parejas).
export function MatchOptionCard({
  option,
  names,
  highlight,
  title,
}: {
  option: MatchOption
  names: Record<string, string>
  highlight?: boolean
  title?: string
}) {
  const pctA = Math.round(option.pWinA * 100)
  const pctB = 100 - pctA
  const teamName = (t: [string, string]) => `${names[t[0]] ?? '?'} + ${names[t[1]] ?? '?'}`

  return (
    <div className={`card vs-card${highlight ? ' selected' : ''}`}>
      {title && (
        <div className="row spread" style={{ marginBottom: 6 }}>
          <span className="tiny" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {title}
          </span>
          {highlight && <span className="badge cal">Recomendado</span>}
        </div>
      )}
      <div className="row spread">
        <span className="team">
          <span className="dot dot-a" style={{ marginRight: 6 }} />
          {teamName(option.teamA)}
        </span>
      </div>
      <div className="prob-bar" aria-hidden>
        <div className="prob-a" style={{ width: `${pctA}%` }} />
        <div className="prob-b" style={{ width: `${pctB}%` }} />
      </div>
      <div className="row spread">
        <span className="team">
          <span className="dot dot-b" style={{ marginRight: 6 }} />
          {teamName(option.teamB)}
        </span>
      </div>
      <div className="row spread" style={{ marginTop: 8 }}>
        <span className="pct">
          <span className="dot dot-a" /> {pctA}%
        </span>
        <span className="tiny">
          {option.repeats === 0 ? 'parejas nuevas' : `parejas repetidas ${option.repeats}×`}
        </span>
        <span className="pct">
          <span className="dot dot-b" /> {pctB}%
        </span>
      </div>
    </div>
  )
}
