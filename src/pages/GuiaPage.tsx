import { CalendarDays, Smartphone, Trophy, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../ui'
import { markGuiaVista } from './perfil/guia'
import '../styles/perfil.css'

// Guía rápida: 3 pasos, salteable. Se ve sola después de entrar por primera
// vez (ver AccesoPage) y se puede volver a ver desde Perfil.

type Step = { icon: LucideIcon; title: string; lines: string[] }

const STEPS: Step[] = [
  { icon: CalendarDays, title: 'Anotate', lines: ['Desde el lunes, tocá Me anoto.'] },
  { icon: Trophy, title: 'Cargá el resultado', lines: ['Después del partido, en unos pocos toques.'] },
  {
    icon: Smartphone,
    title: 'Instalala',
    lines: ['iPhone (Safari): Compartir → Agregar a inicio.', 'Android: menú ⋮ → Instalar app.'],
  },
]

// ya instalada como app: el paso de instalar sobra
function isInstalled(): boolean {
  try {
    const nav = navigator as Navigator & { standalone?: boolean }
    return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  } catch {
    return false
  }
}

const SWIPE_PX = 50

export function GuiaPage() {
  const navigate = useNavigate()
  const [steps] = useState(() => (isInstalled() ? STEPS.slice(0, 2) : STEPS))
  const [index, setIndex] = useState(0)
  const touchX = useRef<number | null>(null)

  const step = steps[index]
  const last = index === steps.length - 1

  const done = () => {
    markGuiaVista()
    navigate('/')
  }
  const next = () => (last ? done() : setIndex(index + 1))
  const prev = () => setIndex(Math.max(0, index - 1))

  return (
    <main
      className="page page--bare perfil-guide"
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        touchX.current = null
        if (dx < -SWIPE_PX && !last) next()
        else if (dx > SWIPE_PX) prev()
      }}
    >
      <div className="perfil-guide__top">
        {!last && (
          <Button variant="tertiary" onClick={done}>
            Saltear
          </Button>
        )}
      </div>

      {/* la región viva queda fija; adentro cambia el paso (y se anuncia) */}
      <div aria-live="polite">
        <div className="perfil-guide__step" key={index}>
          <span className="perfil-guide__icon" aria-hidden>
            <step.icon size={52} strokeWidth={1.8} />
          </span>
          <h1 className="t-title-2">{step.title}</h1>
          {step.lines.map((line) => (
            <p className="perfil-guide__line" key={line}>
              {line}
            </p>
          ))}
        </div>
      </div>

      <div className="stack stack--lg">
        <div className="perfil-dots" aria-hidden>
          {steps.map((s, i) => (
            <span key={s.title} className={`perfil-dot${i === index ? ' perfil-dot--on' : ''}`} />
          ))}
        </div>
        <span className="sr-only">
          Paso {index + 1} de {steps.length}
        </span>
        <Button variant="primary" size="lg" block onClick={next}>
          {last ? 'Empezar' : 'Siguiente'}
        </Button>
      </div>
    </main>
  )
}
