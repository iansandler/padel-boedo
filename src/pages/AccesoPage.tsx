import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { GUIA_VISTA_KEY } from './GuiaPage'

// Puerta de entrada: sin contraseñas ni códigos. Tu EMAIL es el dueño de tu
// cuenta: reclamar tu jugador desde otro dispositivo exige conocerlo.
export function AccesoPage() {
  const { listClaimable, registerMember, needsPlayerLink } = useData()
  const navigate = useNavigate()
  const [claimable, setClaimable] = useState<{ id: string; name: string; hasEmail: boolean }[] | null>(null)
  const [claiming, setClaiming] = useState<{ id: string; name: string; hasEmail: boolean } | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listClaimable()
      .then(setClaimable)
      .catch(() => setClaimable([]))
  }, [listClaimable])

  const friendly = (m: string) =>
    m === 'email_incorrecto'
      ? 'Ese no es el email de esta cuenta. Si es tu jugador, usá el email con el que te registraste.'
      : m === 'email_invalido'
        ? 'Ingresá un email válido.'
        : m.includes('permission denied')
          ? 'Se cortó la conexión con el servidor. Recargá la página y volvé a intentar.'
          : m

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      if (!localStorage.getItem(GUIA_VISTA_KEY)) navigate('/guia')
    } catch (e) {
      setError(friendly(e instanceof Error ? e.message : 'Algo salió mal'))
    } finally {
      setBusy(false)
    }
  }

  const emailOk = email.includes('@') && email.includes('.')
  const showCreate = creating || (claimable !== null && claimable.length === 0)

  return (
    <main>
      <div style={{ textAlign: 'center', margin: '36px 0 22px' }}>
        <div style={{ fontSize: 52 }}>🎾</div>
        <h1 style={{ marginBottom: 4 }}>Pádel Boedo</h1>
        <p className="muted" style={{ margin: 0 }}>
          El abono del jueves, organizado.
        </p>
      </div>

      {needsPlayerLink && !claiming && (
        <div className="card tiny" style={{ borderColor: 'rgba(245,200,76,.4)' }}>
          👋 Estás entrando desde otro dispositivo (o navegador). Tocá tu nombre y confirmá tu email para
          reconectar tu cuenta — no perdés nada de tu historial.
        </div>
      )}

      {claimable === null ? (
        <p className="empty">Cargando…</p>
      ) : claiming ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Hola, {claiming.name} 👋</h2>
          <p className="tiny">
            {claiming.hasEmail
              ? 'Confirmá tu email para entrar (es el dueño de tu cuenta).'
              : 'Ingresá tu email: queda vinculado como dueño de esta cuenta.'}
          </p>
          <div className="row" style={{ gap: 8 }}>
            <input
              type="email"
              inputMode="email"
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && emailOk && run(() => registerMember(null, claiming.id, email))}
              autoFocus
            />
            <button
              className="primary"
              disabled={!emailOk || busy}
              onClick={() => run(() => registerMember(null, claiming.id, email))}
            >
              Entrar
            </button>
          </div>
          <button className="ghost small" style={{ marginTop: 10 }} onClick={() => setClaiming(null)}>
            ← No soy {claiming.name}
          </button>
        </div>
      ) : (
        <>
          {claimable.length > 0 && !showCreate && (
            <div className="card">
              <h2 style={{ marginTop: 0 }}>¿Quién sos?</h2>
              <p className="tiny">Tocá tu nombre. (¿Cambiaste de celular? Tocá tu nombre igual.)</p>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                {claimable.map((p) => (
                  <button key={p.id} disabled={busy} onClick={() => setClaiming(p)}>
                    {p.name}
                  </button>
                ))}
              </div>
              <button className="ghost small" style={{ marginTop: 10 }} onClick={() => setCreating(true)}>
                No estoy en la lista → crear mi cuenta
              </button>
            </div>
          )}

          {showCreate && (
            <div className="card">
              <h2 style={{ marginTop: 0 }}>{claimable.length === 0 ? '¡Bienvenido! Creá tu cuenta' : 'Crear mi cuenta'}</h2>
              <label className="field">
                <span>Tu nombre</span>
                <input placeholder="ej: Fran" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus />
              </label>
              <label className="field">
                <span>Tu email (el dueño de tu cuenta)</span>
                <input
                  type="email"
                  inputMode="email"
                  placeholder="tu@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <div className="row" style={{ gap: 8 }}>
                <button
                  className="primary"
                  style={{ flex: 1 }}
                  disabled={!name.trim() || !emailOk || busy}
                  onClick={() => run(() => registerMember(name, null, email))}
                >
                  Entrar
                </button>
                {claimable.length > 0 && (
                  <button className="ghost" onClick={() => setCreating(false)}>
                    ← Volver
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {error && (
        <div className="card tiny" style={{ borderColor: 'rgba(255,122,122,.4)' }}>
          ❌ {error}
        </div>
      )}
    </main>
  )
}
