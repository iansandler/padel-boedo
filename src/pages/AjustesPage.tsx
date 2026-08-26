import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

export function AjustesPage() {
  const { group, configureAbono, players, myPlayerId, renamePlayer } = useData()
  const auth = useAuth()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editingName, setEditingName] = useState(false)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal')
    } finally {
      setBusy(false)
    }
  }

  const me = players.find((p) => p.id === myPlayerId)

  return (
    <main>
      <h1>Ajustes</h1>

      {!auth.isLocal && (
        <>
          <h2>Tu cuenta</h2>
          <div className="card">
            <div className="row spread">
              <span>
                <span style={{ fontWeight: 650 }}>{me?.name ?? '—'}</span>
                <br />
                <span className="tiny">{me?.email ?? 'tu jugador en el grupo'}</span>
              </span>
              {me && !editingName && (
                <button
                  className="small ghost"
                  onClick={() => {
                    setNewName(me.name)
                    setEditingName(true)
                  }}
                >
                  ✏️ Nombre
                </button>
              )}
            </div>
            {editingName && me && (
              <div className="row" style={{ gap: 8, marginTop: 8 }}>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} autoFocus />
                <button
                  className="small primary"
                  disabled={!newName.trim() || busy}
                  onClick={() =>
                    run(async () => {
                      await renamePlayer(me.id, newName)
                      setEditingName(false)
                    })
                  }
                >
                  OK
                </button>
                <button className="small ghost" onClick={() => setEditingName(false)}>
                  ✕
                </button>
              </div>
            )}
            <div className="row" style={{ gap: 8, marginTop: 12 }}>
              {confirmDelete ? (
                <>
                  <button className="small danger" disabled={busy} onClick={() => run(() => auth.deleteAccount())}>
                    Sí, eliminar mi cuenta
                  </button>
                  <button className="small ghost" onClick={() => setConfirmDelete(false)}>
                    Cancelar
                  </button>
                </>
              ) : (
                <button className="small danger" onClick={() => setConfirmDelete(true)}>
                  Eliminar cuenta
                </button>
              )}
            </div>
            {confirmDelete && (
              <p className="tiny" style={{ color: 'var(--red)', marginBottom: 0 }}>
                Elimina tu usuario de este dispositivo. Tu jugador y toda la historia del grupo se conservan (se
                puede volver a reclamar al entrar de nuevo).
              </p>
            )}
          </div>
        </>
      )}

      {group && (
        <>
          <h2>Abono</h2>
          <div className="card">
            <p className="tiny" style={{ marginTop: 0 }}>
              El día fijo de la cancha: las fechas se crean solas. El costo del mes, los abonados y las parejas
              fijas se cargan en <Link to="/plata">Plata</Link>.
            </p>
            <div className="row" style={{ gap: 8 }}>
              <select
                value={group.abonoWeekday ?? ''}
                onChange={(e) =>
                  run(() => configureAbono(e.target.value === '' ? null : Number(e.target.value), group.abonoCupos))
                }
              >
                <option value="">Sin abono</option>
                {WEEKDAYS.map((d, i) => (
                  <option key={i} value={i}>
                    Todos los {d.toLowerCase()}s
                  </option>
                ))}
              </select>
              {group.abonoWeekday != null && (
                <select
                  value={group.abonoCupos}
                  onChange={(e) => run(() => configureAbono(group.abonoWeekday, Number(e.target.value)))}
                  style={{ maxWidth: 120 }}
                >
                  {[4, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} cupos
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </>
      )}

      <h2>Info</h2>
      <div className="card">
        <p style={{ margin: '0 0 8px' }}>
          <Link to="/guia">✨ Ver la guía de la app</Link>
        </p>
        <p style={{ margin: '0 0 8px' }}>
          <Link to="/jugadores">👥 Jugadores e invitados</Link>
        </p>
        <p style={{ margin: '0 0 8px' }}>
          <Link to="/prioridad">Las reglas de cupos y plata</Link>
        </p>
        <p style={{ margin: '0 0 8px' }}>
          <Link to="/puntos">¿Cómo se calculan los puntos del ranking?</Link>
        </p>
        <p style={{ margin: 0 }}>
          <Link to="/privacidad">Política de privacidad</Link>
        </p>
      </div>

      {error && (
        <div className="card tiny" style={{ borderColor: 'rgba(255,122,122,.4)' }}>
          ❌ {error}
        </div>
      )}
    </main>
  )
}
