import { Link } from 'react-router-dom'

// Las reglas del abono, públicas y no negociables: la app las aplica sola.
export function PrioridadPage() {
  return (
    <main>
      <p style={{ margin: '0 0 4px' }}>
        <Link to="/" className="tiny">
          ← Volver
        </Link>
      </p>
      <h1>Las reglas del jueves</h1>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>La inscripción</h2>
        <p className="muted" style={{ margin: 0 }}>
          Se abre el <b>lunes</b> de cada semana. Si el lunes confirman 4, juegan esos 4 y listo. El que confirma
          el martes entra a la lista de espera detrás de todos los del lunes — <b>el día en que confirmás es lo
          primero</b>, siempre.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Si sobran anotados del mismo día</h2>
        <p className="muted">Ahí (y solo ahí) desempatan las prioridades, en este orden:</p>
        <p className="muted">
          <b>1. El que menos jugó en el mes va primero.</b> El abono es de todos: se rota.
        </p>
        <p className="muted">
          <b>2. Bajarse después de confirmar penaliza.</b> Te resta prioridad las semanas siguientes; bajarse el
          mismo día del partido resta el doble, y no presentarte sin avisar es lo peor de todo. Nada es para
          siempre: las penalizaciones se borran solas con las semanas.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          <b>3. Último desempate: el ranking.</b> A igualdad de todo lo anterior, entra el mejor del ranking.
          <br />
          <span className="tiny">
            Además: los abonados del mes siempre van antes que los invitados, y el orden se ve en la app con la
            explicación de cada uno — nadie puede tocarlo a mano.
          </span>
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Mes con parejas fijas</h2>
        <p className="muted" style={{ margin: 0 }}>
          Si el grupo decide jugar un mes con parejas fijas (se arma en Plata), el cupo del jueves es por{' '}
          <b>pareja completa</b>: entran las 2 parejas (con sus dos miembros confirmados) que menos veces jugaron
          juntas en el mes. Si falta la mitad de una pareja, los sueltos completan los lugares por prioridad
          individual — nadie se queda sin jugar por culpa de su compañero.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>La plata</h2>
        <p className="muted">
          <b>Pagás lo que jugás.</b> Cada noche del abono cuesta lo mismo (costo del mes ÷ jueves del mes) y se
          divide entre los 4 que jugaron.
        </p>
        <p className="muted">
          Al arrancar el mes, cada abonado pone su cuota para cubrir el abono. Al mes siguiente tu aporte se
          ajusta solo con lo que realmente jugaste: <b>quien jugó 2 paga 2, quien jugó 1 paga 1, quien no jugó no
          paga</b>.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          El invitado que juega una noche paga su parte en el momento y queda a cuenta del pozo. Bajarse o faltar{' '}
          <b>nunca cuesta plata</b> — solo prioridad.
        </p>
      </div>

      <p className="tiny" style={{ textAlign: 'center' }}>
        ¿Y el pronóstico y el ranking? <Link to="/puntos">Así se calculan los puntos</Link>.
      </p>
    </main>
  )
}
