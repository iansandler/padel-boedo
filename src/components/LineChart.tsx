import { TrendingUp } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { fmtShort } from '../lib/format'
import type { RatingPoint } from '../lib/types'
import { EmptyState } from '../ui'
import '../styles/ranking.css'

// Evolución de los puntos de un jugador. SVG al ancho real del contenedor
// (ResizeObserver): la línea y los textos nunca se deforman. Arranca en 1000
// (todos empiezan ahí), así con un solo partido ya hay línea. Al pasar el
// dedo muestra el valor de cada partido.

const H = 160
const PAD = { top: 28, right: 6, bottom: 24, left: 6 }
const START = 1000

type Pt = { x: number; y: number; points: number; date: string | null }

export function LineChart({ history }: { history: RatingPoint[] }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setWidth(Math.floor(el.getBoundingClientRect().width))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pts = useMemo<Pt[]>(() => {
    if (history.length === 0 || width === 0) return []
    const series = [
      { points: START, date: null as string | null },
      ...history.map((h) => ({ points: h.points, date: h.date as string | null })),
    ]
    const values = series.map((s) => s.points)
    const lo = Math.min(...values)
    const hi = Math.max(...values)
    const span = Math.max(hi - lo, 20)
    const yMin = lo - span * 0.06
    const yMax = hi + span * 0.06
    const innerW = width - PAD.left - PAD.right
    const innerH = H - PAD.top - PAD.bottom
    return series.map((s, i) => ({
      ...s,
      x: PAD.left + (i / (series.length - 1)) * innerW,
      y: PAD.top + (1 - (s.points - yMin) / (yMax - yMin)) * innerH,
    }))
  }, [history, width])

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (pts.length === 0) return
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left
    let best = 0
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].x - x) < Math.abs(pts[best].x - x)) best = i
    setActive(best)
  }

  if (history.length === 0) {
    return (
      <div ref={wrapRef} className="rank-chart">
        <EmptyState icon={TrendingUp} title="Jugá un partido para ver la evolución" />
      </div>
    )
  }

  const first = pts[0]
  const last = pts[pts.length - 1]
  const baseY = H - PAD.bottom
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const area = first && last ? `${line} L${last.x.toFixed(1)},${baseY} L${first.x.toFixed(1)},${baseY} Z` : ''
  const hot = active !== null ? pts[active] : null
  const anchorOf = (x: number) => (x < 56 ? 'start' : x > width - 56 ? 'end' : 'middle')
  const lastPoints = history[history.length - 1].points

  return (
    <div ref={wrapRef} className="rank-chart">
      {width > 0 && first && last && (
        <svg
          width={width}
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          role="img"
          aria-label={`Evolución: de ${START} a ${lastPoints} puntos en ${history.length} partidos`}
          onPointerDown={onPointer}
          onPointerMove={onPointer}
          onPointerLeave={() => setActive(null)}
          onPointerCancel={() => setActive(null)}
        >
          <line className="rank-chart__base" x1={PAD.left} x2={width - PAD.right} y1={baseY} y2={baseY} />
          <path className="rank-chart__area" d={area} />
          <path className="rank-chart__line" d={line} />

          {hot ? (
            <>
              <line className="rank-chart__guide" x1={hot.x} x2={hot.x} y1={PAD.top - 6} y2={baseY} />
              <circle className="rank-chart__dot" cx={hot.x} cy={hot.y} r={5} />
              <text className="rank-chart__label rank-chart__label--strong" x={hot.x} y={14} textAnchor={anchorOf(hot.x)}>
                {hot.points} · {hot.date ? fmtShort(hot.date) : 'Inicio'}
              </text>
            </>
          ) : (
            <>
              <circle className="rank-chart__dot" cx={first.x} cy={first.y} r={3} />
              <circle className="rank-chart__dot" cx={last.x} cy={last.y} r={4} />
              <text className="rank-chart__label" x={first.x} y={first.y - 10} textAnchor="start">
                {first.points}
              </text>
              <text className="rank-chart__label rank-chart__label--strong" x={last.x} y={last.y - 10} textAnchor="end">
                {last.points}
              </text>
            </>
          )}

          <text className="rank-chart__label" x={PAD.left} y={H - 6} textAnchor="start">
            {fmtShort(history[0].date)}
          </text>
          {history.length > 1 && (
            <text className="rank-chart__label" x={width - PAD.right} y={H - 6} textAnchor="end">
              {fmtShort(history[history.length - 1].date)}
            </text>
          )}
        </svg>
      )}
    </div>
  )
}
