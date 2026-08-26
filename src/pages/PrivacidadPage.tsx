import { Link } from 'react-router-dom'

// Política de privacidad — requisito de Google Play y App Store.
// URL pública: https://padel-parejo.vercel.app/privacidad
export function PrivacidadPage() {
  return (
    <main>
      <p style={{ margin: '0 0 4px' }}>
        <Link to="/" className="tiny">
          ← Volver
        </Link>
      </p>
      <h1>Política de privacidad</h1>
      <p className="tiny">Última actualización: agosto 2026 · Aplica a la app y web "Pádel Boedo".</p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Qué datos guardamos</h2>
        <p className="muted">
          <b>Identificador anónimo.</b> Al usar la app se crea una cuenta anónima (un código aleatorio) para que
          solo los miembros de tu grupo vean sus datos. No requiere nombre, email ni teléfono.
        </p>
        <p className="muted">
          <b>Email (opcional).</b> Solo si elegís vincularlo para recuperar tu cuenta. No lo usamos para otra
          cosa ni enviamos publicidad.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          <b>Datos del juego.</b> Nombres de jugadores tal como los carga tu grupo, resultados de partidos y las
          estadísticas que se derivan de ellos. Son visibles únicamente para los miembros del grupo.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Qué NO hacemos</h2>
        <p className="muted" style={{ margin: 0 }}>
          No vendemos ni compartimos tus datos. No usamos rastreadores de publicidad ni analytics de terceros. No
          accedemos a tus contactos, ubicación, cámara ni a nada del teléfono. No enviamos emails salvo los
          códigos de verificación que vos pedís.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Dónde viven los datos</h2>
        <p className="muted" style={{ margin: 0 }}>
          En Supabase (infraestructura sobre AWS, base de datos PostgreSQL) con acceso restringido por reglas a
          nivel de fila: cada usuario solo puede leer y escribir los datos de los grupos a los que pertenece.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Eliminar tu cuenta y tus datos</h2>
        <p className="muted" style={{ margin: 0 }}>
          Desde Ajustes → "Eliminar mi cuenta" podés borrar tu cuenta en cualquier momento. Los grupos donde sos
          el único miembro se eliminan con todos sus partidos. También podés abandonar un grupo sin eliminar tu
          cuenta.
        </p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Contacto</h2>
        <p className="muted" style={{ margin: 0 }}>
          Por cualquier consulta sobre tus datos: <b>ian@familycapital.com.ar</b>
        </p>
      </div>
    </main>
  )
}
