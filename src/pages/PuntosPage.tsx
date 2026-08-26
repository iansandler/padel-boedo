import { Link } from 'react-router-dom'

// Transparencia del sistema de puntos: la opacidad del cálculo es la queja
// más repetida contra las apps de ranking. Acá se explica sin fórmulas.
export function PuntosPage() {
  return (
    <main>
      <p style={{ margin: '0 0 4px' }}>
        <Link to="/" className="tiny">
          ← Volver
        </Link>
      </p>
      <h1>¿Cómo se calculan los puntos?</h1>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>La idea en una frase</h2>
        <p className="muted" style={{ margin: 0 }}>
          Tu puntaje sube cuando ganás <b>más de lo esperado</b> y baja cuando perdés contra rivales que deberías
          haber vencido. No todos los partidos valen lo mismo.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Las reglas</h2>
        <p className="muted">
          <b>1. Todos arrancan en 1000.</b> Sin historia no hay diferencias: el ranking se construye jugando.
        </p>
        <p className="muted">
          <b>2. Cada set cuenta por separado.</b> Ganar 6-0 mueve más puntos que ganar 7-6. Un partidazo apretado
          que perdés 7-6 7-6 te resta muy poco.
        </p>
        <p className="muted">
          <b>3. Lo esperado importa.</b> Si la pareja favorita gana, los puntos que se mueven son pocos. Las
          sorpresas mueven mucho.
        </p>
        <p className="muted">
          <b>4. El mérito se reparte con memoria.</b> Si un jugador gana casi siempre que juega con cierto
          compañero pero pierde con los demás, el sistema aprende quién de los dos empuja al equipo. Por eso
          conviene rotar parejas: el ranking se vuelve más preciso.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          <b>5. La confianza también puntúa.</b> El número que ves es una estimación prudente: con pocos partidos
          el sistema te muestra la etiqueta <span className="badge cal">calibrando</span> y tu puntaje sube a
          medida que acumulás evidencia, no solo victorias.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>¿Y el armado de partidos?</h2>
        <p className="muted" style={{ margin: 0 }}>
          Cuando elegís quiénes van a jugar, probamos todas las combinaciones de parejas posibles y calculamos la
          probabilidad de victoria de cada una. Te recomendamos la más cercana al 50/50, con un empujoncito a las
          parejas que nunca jugaron juntas.
        </p>
      </div>

      <p className="tiny" style={{ textAlign: 'center' }}>
        Para curiosos: usamos un modelo bayesiano de habilidad (openskill/Weng-Lin, la familia de TrueSkill de
        Xbox), actualizado set a set con peso por margen de games.
      </p>
    </main>
  )
}
