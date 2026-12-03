import { isEven } from '../lib/analysis'
import { joinNames } from '../lib/format'
import { repeatsText, type MatchOption } from '../lib/matchmaker'
import { Card, ProbabilityBar } from '../ui'
import '../styles/ranking.css'

// Una forma de armar el partido: las dos parejas, el pronóstico (barra y %)
// y qué se repite: el partido entero o alguna de las parejas. `highlight` = la opción más pareja
// (solo un rótulo: sin marco ni tinte).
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
  // separado: "ya jugaron así" sumaba las dos parejas y parecía que el partido se repetía
  const repeats = repeatsText(option, names)
  // en palabras, para distinguir las opciones de un vistazo (los % de dos opciones pueden parecerse)
  const balance = isEven(option.pWinA) ? 'Parejo' : Math.max(pctA, pctB) < 65 ? 'Leve favorito' : 'Favorito claro'

  return (
    <Card className="rank-option">
      {(title || highlight) && (
        <div className="rank-option__head">
          {title && <span className="t-label">{title}</span>}
          {highlight && <span className="t-label">Más parejo</span>}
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
      <span className="t-footnote">
        {balance} · {repeats}
      </span>
    </Card>
  )
}
