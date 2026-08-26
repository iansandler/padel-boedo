import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

export const GUIA_VISTA_KEY = 'pp-guia-vista'

// Onboarding interactivo: 5 pasos con mini-maquetas de la app.
// Salteable siempre; se puede volver a ver desde Ajustes.
export function GuiaPage() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)

  const done = () => {
    localStorage.setItem(GUIA_VISTA_KEY, '1')
    navigate('/')
  }

  const steps = [
    {
      icon: '📅',
      title: 'Todos los jueves hay cancha',
      body: (
        <>
          <p className="muted">
            El abono es fijo: las fechas aparecen solas en la app. <b>La inscripción abre cada LUNES</b> — ese
            día entrás y tocás "Me anoto". Cada uno se anota a sí mismo, únicamente.
          </p>
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            <div className="row spread">
              <span style={{ fontWeight: 700 }}>jueves 10 sept</span>
              <span className="badge cal">ABONO</span>
            </div>
            <p className="muted" style={{ margin: '8px 0 0' }}>
              🔒 La inscripción abre el <b>lunes 7 sept</b>.
            </p>
          </div>
          <p className="tiny">Así se ve una fecha antes de su lunes. Cuando llega el lunes, se abre sola.</p>
        </>
      ),
    },
    {
      icon: '🏁',
      title: 'Los cupos se ordenan solos',
      body: (
        <>
          <p className="muted">
            Son 4 lugares. <b>Primero manda el día en que confirmaste</b> (lunes le gana a martes, siempre). Si
            sobran anotados del mismo día: va primero <b>el que menos jugó en el mes</b>, bajarse tarde o faltar
            penaliza (y se borra con las semanas), y desempata el mejor ranking.
          </p>
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            {[
              ['1. Fran', 'lunes · jugó 0'],
              ['2. Sebi', 'lunes · jugó 1'],
              ['3. Gabi', 'lunes · jugó 1 · ⚠️'],
              ['4. Ian', 'lunes · jugó 2'],
            ].map(([n, d]) => (
              <div className="row spread" key={n} style={{ padding: '3px 0' }}>
                <span style={{ fontWeight: 650 }}>{n}</span>
                <span className="tiny">{d}</span>
              </div>
            ))}
            <div className="tiny" style={{ marginTop: 6, fontWeight: 700 }}>
              EN ESPERA
            </div>
            <div className="row spread" style={{ padding: '3px 0', opacity: 0.7 }}>
              <span style={{ fontWeight: 650 }}>5. Lucas</span>
              <span className="tiny">martes · jugó 0</span>
            </div>
          </div>
          <p className="tiny">
            Lucas jugó menos que todos… pero confirmó el martes. Cada número se toca y muestra su explicación —
            las reglas deciden, nadie puede reordenar a mano.
          </p>
        </>
      ),
    },
    {
      icon: '👥',
      title: 'Parejas con pronóstico',
      body: (
        <>
          <p className="muted">
            Con el cupo lleno se eligen las parejas — libres, o las <b>fijas del mes</b> si el grupo así lo
            decidió. La app calcula el pronóstico del partido con el nivel real de cada uno.
          </p>
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            <div className="row spread">
              <span className="team">
                <span className="dot dot-a" style={{ marginRight: 6 }} /> Fran + Ian
              </span>
              <span className="pct">58%</span>
            </div>
            <div className="prob-bar">
              <div className="prob-a" style={{ width: '58%' }} />
              <div className="prob-b" style={{ width: '42%' }} />
            </div>
            <div className="row spread">
              <span className="team">
                <span className="dot dot-b" style={{ marginRight: 6 }} /> Sebi + Gabi
              </span>
              <span className="pct">42%</span>
            </div>
          </div>
          <p className="tiny">Después se carga el resultado ahí mismo y alimenta el ranking.</p>
        </>
      ),
    },
    {
      icon: '💰',
      title: 'Pagás lo que jugás',
      body: (
        <>
          <p className="muted">
            Cada noche cuesta lo mismo y la pagan los 4 que jugaron. Al arrancar el mes todos ponen su cuota, y
            el mes siguiente se ajusta solo: <b>quien jugó 2 paga 2, quien jugó 1 paga 1, quien no jugó no
            paga.</b>
          </p>
          <div className="stat-grid">
            <div className="stat-tile">
              <div className="v">2</div>
              <div className="k">Jugaste</div>
            </div>
            <div className="stat-tile">
              <div className="v">2</div>
              <div className="k">Pagás</div>
            </div>
            <div className="stat-tile">
              <div className="v">😌</div>
              <div className="k">Sin dramas</div>
            </div>
          </div>
          <p className="tiny" style={{ marginTop: 8 }}>
            El invitado que juega una noche paga su parte y queda a cuenta del pozo. Bajarse o faltar{' '}
            <b>nunca cuesta plata</b> — solo prioridad. Todo se ve en la pestaña Plata.
          </p>
        </>
      ),
    },
    {
      icon: '🏆',
      title: 'El ranking aprende solo',
      body: (
        <>
          <p className="muted">
            Todos arrancan en <b>1000</b>. Cada set cuenta: ganar 6-0 vale más que 7-6, y las sorpresas mueven
            más que los resultados esperables. Con las semanas, el sistema detecta el nivel real de cada uno —
            incluso quién carrea a quién 😏.
          </p>
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            {[
              ['1', 'Fran', '1122', '▲ 22'],
              ['2', 'Ian', '1080', '▲ 9'],
              ['3', 'Sebi', '964', '▼ 12'],
            ].map(([pos, n, pts, t]) => (
              <div className="row spread" key={n} style={{ padding: '3px 0' }}>
                <span>
                  <b style={{ marginRight: 8, color: 'var(--ink-3)' }}>{pos}</b>
                  <span style={{ fontWeight: 650 }}>{n}</span>
                </span>
                <span>
                  <b>{pts}</b>{' '}
                  <span className={t.startsWith('▲') ? 'trend-up' : 'trend-down'} style={{ fontSize: 12 }}>
                    {t}
                  </span>
                </span>
              </div>
            ))}
          </div>
          <p className="tiny">
            Las reglas completas viven en la app (Fechas → "Las reglas") para cortar cualquier discusión de
            vestuario.
          </p>
        </>
      ),
    },
    {
      icon: '📲',
      title: 'Instalala como app',
      body: (
        <>
          <p className="muted">
            Queda con su ícono en tu pantalla de inicio, a pantalla completa y con tu sesión guardada. Un paso y
            listo:
          </p>
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            <p className="muted" style={{ marginTop: 0 }}>
              <b>🤖 Android (Chrome)</b>
              <br />
              Menú <b>⋮</b> (arriba a la derecha) → <b>"Agregar a la pantalla principal"</b> (o "Instalar app").
            </p>
            <p className="muted" style={{ marginBottom: 0 }}>
              <b>🍎 iPhone (Safari)</b>
              <br />
              Botón <b>Compartir</b> (el cuadradito con la flecha ↑, abajo al medio) →{' '}
              <b>"Agregar a inicio"</b>.
            </p>
          </div>
          <p className="tiny">
            En iPhone tiene que ser desde <b>Safari</b> (desde Chrome/Instagram no aparece la opción).
          </p>
        </>
      ),
    },
  ]

  const s = steps[step]
  const last = step === steps.length - 1

  return (
    <main>
      <div className="row spread" style={{ marginTop: 8 }}>
        <span className="tiny">
          Guía · {step + 1} de {steps.length}
        </span>
        <button className="ghost small" onClick={done}>
          Saltear ✕
        </button>
      </div>

      <div style={{ textAlign: 'center', margin: '18px 0 6px' }}>
        <div style={{ fontSize: 46 }}>{s.icon}</div>
        <h1 style={{ margin: '6px 0 12px' }}>{s.title}</h1>
      </div>
      <div>{s.body}</div>

      {/* dots */}
      <div className="row" style={{ justifyContent: 'center', gap: 7, margin: '16px 0' }}>
        {steps.map((_, i) => (
          <span
            key={i}
            onClick={() => setStep(i)}
            style={{
              width: 8,
              height: 8,
              borderRadius: 99,
              cursor: 'pointer',
              background: i === step ? 'var(--accent)' : 'var(--border)',
            }}
          />
        ))}
      </div>

      <div className="row" style={{ gap: 8 }}>
        {step > 0 && (
          <button onClick={() => setStep(step - 1)} style={{ flex: 1 }}>
            ← Atrás
          </button>
        )}
        <button className="primary" style={{ flex: 2 }} onClick={() => (last ? done() : setStep(step + 1))}>
          {last ? '¡A jugar! 🎾' : 'Siguiente →'}
        </button>
      </div>
    </main>
  )
}
