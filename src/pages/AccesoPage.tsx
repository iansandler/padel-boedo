import { ChevronLeft, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { Button, Card, EmptyState, Field, IconButton, ListRow, Notice, Skeleton } from '../ui'
import { guiaVista, markGuiaVista } from './perfil/guia'
import '../styles/perfil.css'

// Puerta de entrada: sin contraseñas ni códigos. Tu EMAIL es el dueño de tu
// cuenta: reclamar tu jugador desde otro dispositivo exige conocerlo.
// (Recordar quién sos en este dispositivo lo hace DataContext.registerMember.)

type Claimable = { id: string; name: string; hasEmail: boolean }

// anchos del esqueleto de la lista (parecen nombres)
const SKELETON_WIDTHS = ['42%', '30%', '48%', '36%', '28%']

function friendly(m: string, name: string | null): string {
  if (m === 'email_incorrecto') return name ? `Ese email no es el de ${name}.` : 'Ese email no es el de esta cuenta.'
  if (m === 'email_invalido') return 'Ingresá un email válido.'
  if (m.includes('jugador_invalido')) return 'Ese jugador ya no está. Volvé y elegí de nuevo.'
  if (m.includes('nombre vacío')) return 'Escribí tu nombre.'
  if (m.includes('permission denied') || m.includes('no autenticado'))
    return 'Se cortó la conexión. Recargá y probá de nuevo.'
  if (/failed to fetch|network|load failed/i.test(m)) return 'Sin conexión. Probá de nuevo.'
  return m
}

export function AccesoPage() {
  const { listClaimable, registerMember, needsPlayerLink } = useData()
  const navigate = useNavigate()
  const location = useLocation()
  // null = cargando · 'error' = no se pudo traer la lista
  const [claimable, setClaimable] = useState<Claimable[] | null | 'error'>(null)
  const [claiming, setClaiming] = useState<Claimable | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setClaimable(null)
    listClaimable()
      .then(setClaimable)
      .catch(() => setClaimable('error'))
  }, [listClaimable])

  useEffect(() => {
    load()
  }, [load])

  const run = async (fn: () => Promise<unknown>) => {
    const isNew = claiming === null
    setBusy(true)
    setError(null)
    try {
      await fn()
      if (!isNew) {
        // ya es del grupo: se queda en la URL que abrió (el link de WhatsApp).
        // La guía sigue a mano en Perfil.
        markGuiaVista()
      } else if (!guiaVista()) {
        navigate('/guia', { replace: true, state: { next: location.pathname + location.search } })
      }
    } catch (e) {
      setError(friendly(e instanceof Error ? e.message : 'Algo salió mal', claiming?.name ?? null))
    } finally {
      setBusy(false)
    }
  }

  const emailOk = email.includes('@') && email.includes('.')
  const list = Array.isArray(claimable) ? claimable : null
  // sin nadie para reclamar (grupo nuevo): directo a crear la cuenta
  const showCreate = creating || (list !== null && list.length === 0)
  const canGoBack = list !== null && list.length > 0

  const pick = (p: Claimable) => {
    setError(null)
    setClaiming(p)
  }
  const back = () => {
    setError(null)
    setClaiming(null)
    setCreating(false)
  }

  // ---------- paso 2: confirmar email (y nombre si es nuevo) ----------
  if (claiming || (showCreate && list !== null)) {
    const isNew = !claiming
    const canSubmit = emailOk && (isNew ? name.trim().length > 0 : true)
    const submit = (e: FormEvent) => {
      e.preventDefault()
      if (!canSubmit || busy) return
      void run(() => (claiming ? registerMember(null, claiming.id, email) : registerMember(name, null, email)))
    }
    return (
      <main className="page page--bare">
        <div className="perfil-acceso__top">
          {(claiming || canGoBack) && <IconButton icon={ChevronLeft} label="Atrás" size={26} onClick={back} />}
        </div>
        <div className="perfil-acceso__head perfil-acceso__head--compact">
          {/* primera pantalla (no hay a quién elegir): con el logo */}
          {!claiming && !canGoBack && (
            <img src="/icon.svg" alt="" width={64} height={64} className="perfil-acceso__logo" />
          )}
          <h1 className="t-title-2">{claiming ? `Entrar como ${claiming.name}` : 'Creá tu cuenta'}</h1>
          <p className="t-subhead">
            {claiming?.hasEmail ? 'Escribí tu email para entrar.' : 'Tu email queda como dueño de tu cuenta.'}
          </p>
        </div>
        <form className="stack stack--lg" onSubmit={submit} noValidate>
          {isNew && (
            <Field label="Tu nombre">
              <input
                className="input"
                placeholder="Ej: Fran"
                value={name}
                maxLength={40}
                autoComplete="given-name"
                autoFocus
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          <Field label="Tu email">
            <input
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="tu@email.com"
              value={email}
              autoFocus={!isNew}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" variant="primary" size="lg" block loading={busy} disabled={!canSubmit}>
            Entrar
          </Button>
        </form>
      </main>
    )
  }

  // ---------- paso 1: ¿quién sos? ----------
  return (
    <main className="page page--bare">
      <div className="perfil-acceso__head">
        <img src="/icon.svg" alt="" width={64} height={64} className="perfil-acceso__logo" />
        <h1 className="t-title-2">¿Quién sos?</h1>
        <p className="t-subhead">
          {needsPlayerLink ? 'Entraste desde otro lado. Tocá tu nombre.' : 'Tocá tu nombre para entrar.'}
        </p>
      </div>

      {claimable === 'error' ? (
        <EmptyState
          icon={WifiOff}
          title="No pudimos traer la lista"
          body="Revisá la conexión."
          action={
            <Button variant="primary" onClick={load}>
              Reintentar
            </Button>
          }
        />
      ) : list === null ? (
        <Card flush>
          <div className="list" aria-busy="true" aria-label="Cargando">
            {SKELETON_WIDTHS.map((w, i) => (
              <div className="list-row" key={i} aria-hidden>
                <Skeleton height={14} width={w} />
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <Card flush>
          <div className="list">
            {list.map((p) => (
              <ListRow key={p.id} title={p.name} onClick={() => pick(p)} chevron />
            ))}
            <ListRow
              title={<span className="perfil-acceso__new">Soy nuevo</span>}
              onClick={() => {
                setError(null)
                setCreating(true)
              }}
              chevron
            />
          </div>
        </Card>
      )}
    </main>
  )
}
