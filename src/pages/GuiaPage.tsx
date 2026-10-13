import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button, PageHeader } from '../ui'
import { guiaVista, markGuiaVista } from './perfil/guia'
import '../styles/perfil.css'

// Guía rápida: una sola pantalla, se lee de un vistazo. La ve sola el que se
// crea la cuenta (ver AccesoPage) y se puede volver a ver desde Perfil.

const STEPS: { title: string; line: string }[] = [
  { title: 'Anotate el lunes', line: 'La lista abre el lunes y los del lunes van primero.' },
  { title: 'Mirá si entrás', line: 'Si venís quedando afuera, tenés prioridad. Si no podés ir, bajate desde la app.' },
  {
    title: 'Después del partido',
    line: 'Cualquiera carga el resultado. Si nadie lo hace, la noche se cierra sola con la lista.',
  },
]

// ya instalada como app: el consejo de instalar sobra
function isInstalled(): boolean {
  try {
    const nav = navigator as Navigator & { standalone?: boolean }
    return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  } catch {
    return false
  }
}

// a dónde volver: la URL que abrió el recién llegado (ej. el link de WhatsApp)
function nextPath(state: unknown): string | null {
  const next = (state as { next?: unknown } | null)?.next
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/guia')) return null
  return next
}

function Steps({ installed }: { installed: boolean }) {
  return (
    <>
      <ol className="perfil-steps">
        {STEPS.map((s, i) => (
          <li className="perfil-step" key={s.title}>
            <span className="perfil-step__n num" aria-hidden>
              {i + 1}
            </span>
            <div className="perfil-step__text">
              <h2 className="t-title-3">{s.title}</h2>
              <p className="t-subhead">{s.line}</p>
            </div>
          </li>
        ))}
      </ol>
      {!installed && (
        <p className="t-footnote">
          Para tenerla a mano: en iPhone, Compartir → Agregar a pantalla de inicio. En Android, ⋮ → Instalar app.
        </p>
      )}
    </>
  )
}

export function GuiaPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [installed] = useState(isInstalled)
  // primera vez: pantalla sola con "Empezar"; desde Perfil, una página más
  const [firstRun] = useState(() => !guiaVista())
  const next = nextPath(location.state)

  const done = () => {
    markGuiaVista()
    // viniendo del registro, la guía no queda en la historia
    if (next) navigate(next, { replace: true })
    else navigate('/')
  }

  if (!firstRun)
    return (
      <main className="page">
        <PageHeader back="/perfil" title="Guía rápida" />
        <Steps installed={installed} />
      </main>
    )

  return (
    <main className="page page--bare perfil-guide">
      <div className="perfil-guide__body">
        <h1 className="page-header__title">Cómo funciona</h1>
        <Steps installed={installed} />
      </div>

      <Button variant="primary" size="lg" block onClick={done}>
        Empezar
      </Button>
    </main>
  )
}
