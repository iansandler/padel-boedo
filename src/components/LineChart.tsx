import { useMemo, useRef, useState } from 'react'
import type { RatingPoint } from '../lib/types'

// Evolución del puntaje de un jugador: una sola serie (sin leyenda), línea de
// 2px con puntos, tooltip al tocar/pasar el dedo. SVG puro, sin dependencias.
export function LineChart({ history }: { history: RatingPoint[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const W = 600
  const H = 220
  const PAD = { top: 16, right: 16, bottom: 26, left: 44 }

  const { points, yTicks, yMin, yMax } = useMemo(() => {
    const values = history.map((h) => h.points)
    const lo = Math.min(...values, 1000)
    const hi = Math.max(...values, 1000)
    const span = Math.max(hi - lo, 40)
    const yMin = lo - span * 0.15
    const yMax = hi + span * 0.15
    const x = (i: number) =>
      history.length === 1
        ? (PAD.left + W - PAD.right) / 2
        : PAD.left + (i / (history.length - 1)) * (W - PAD.left - PAD.right)
    const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * (H - PAD.top - PAD.bottom)
    const points = history.map((h, i) => ({ cx: x(i), cy: y(h.points), h }))
    const step = Math.max(10, Math.round((yMax - yMin) / 4 / 10) * 10)
    const yTicks: number[] = []
    for (let v = Math.ceil(yMin / step) * step; v <= yMax; v += step) yTicks.push(v)
    return { points, yTicks, yMin, yMax }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history])

  if (history.length === 0) {
    return <div className="empty tiny">Sin partidos todavía — acá va a aparecer la evolución.</div>
  }

  const yPix = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * (H - PAD.top - PAD.bottom)
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(' ')

  const pick = (clientX: number) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * W
    let best = 0
    let bestD = Infinity
    points.forEach((p, i) => {
      const d = Math.abs(p.cx - x)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    setHover(best)
  }

  const hp = hover !== null ? points[hover] : null

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', height: 'auto', touchAction: 'pan-y' }}
      role="img"
      aria-label="Evolución del puntaje"
      onMouseMove={(e) => pick(e.clientX)}
      onMouseLeave={() => setHover(null)}
      onTouchStart={(e) => pick(e.touches[0].clientX)}
      onTouchMove={(e) => pick(e.touches[0].clientX)}
    >
      {/* grilla horizontal recesiva */}
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={W - PAD.right} y1={yPix(v)} y2={yPix(v)} stroke="var(--border)" strokeWidth="1" />
          <text x={PAD.left - 8} y={yPix(v) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">
            {v}
          </text>
        </g>
      ))}
      {/* línea base de 1000 (punto de partida de todos) */}
      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={yPix(1000)}
        y2={yPix(1000)}
        stroke="var(--ink-3)"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      <path d={path} fill="none" stroke="var(--data-a)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle
          key={p.h.matchId + i}
          cx={p.cx}
          cy={p.cy}
          r={hover === i ? 6 : 4}
          fill="var(--data-a)"
          stroke="var(--surface)"
          strokeWidth="2"
        />
      ))}
      {hp && (
        <g>
          <line x1={hp.cx} x2={hp.cx} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--ink-3)" strokeWidth="1" strokeDasharray="3 3" />
          {(() => {
            const label = `${hp.h.points} pts`
            const dateLabel = new Date(hp.h.date + 'T12:00:00').toLocaleDateString('es-AR', {
              day: 'numeric',
              month: 'short',
            })
            const boxW = 92
            const bx = Math.min(Math.max(hp.cx - boxW / 2, PAD.left), W - PAD.right - boxW)
            const by = hp.cy < 70 ? hp.cy + 14 : hp.cy - 52
            return (
              <g>
                <rect x={bx} y={by} width={boxW} height={40} rx={8} fill="var(--surface-2)" stroke="var(--border)" />
                <text x={bx + boxW / 2} y={by + 17} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--ink)">
                  {label}
                </text>
                <text x={bx + boxW / 2} y={by + 32} textAnchor="middle" fontSize="11" fill="var(--ink-2)">
                  {dateLabel}
                </text>
              </g>
            )
          })()}
        </g>
      )}
    </svg>
  )
}
