import { joinNames } from '../lib/format'
import type { MatchOption } from '../lib/matchmaker'
import { Card, Pill, ProbabilityBar } from '../ui'
import '../styles/ranking.css'

// Una forma de armar el partido: las dos parejas, el pronóstico (barra y %)
// y si las parejas ya jugaron juntas. `highlight` = la opción más pareja.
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
  const pair = (t: [string, string]) => joinNames(t.map((id) => names[id] ?? '?'))
  const repeats =
    option.repeats === 0
      ? 'Parejas nuevas'
      : `Repetida ${option.repeats} ${option.repeats === 1 ? 'vez' : 'veces'}`

  return (
    <Card className={`rank-option${highlight ? ' rank-option--best' : ''}`}>
      {(title || highlight) && (
        <div className="rank-option__head">
          <span className="rank-option__title">{title}</span>
          {highlight && <Pill tone="accent">Más parejo</Pill>}
        </div>
      )}
      <div className="rank-option__teams">
        <div className="rank-option__team">
          <span className="team-dot team-dot--a" aria-hidden />
          <span className="grow truncate">{pair(option.teamA)}</span>
          <span className="rank-option__pct num">{pctA}%</span>
        </div>
        <ProbabilityBar pA={option.pWinA} />
        <div className="rank-option__team">
          <span className="team-dot team-dot--b" aria-hidden />
          <span className="grow truncate">{pair(option.teamB)}</span>
          <span className="rank-option__pct num">{pctB}%</span>
        </div>
      </div>
      <span className="t-footnote">{repeats}</span>
    </Card>
  )
}
