import { ChevronLeft, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../context/DataContext'
import { Avatar, Button, EmptyAvatar, EmptyState, Field, IconButton, Notice, Skeleton } from '../ui'
import { guiaVista } from './perfil/guia'
import '../styles/perfil.css'

// Puerta de entrada: sin contraseñas ni códigos. Tu EMAIL es el dueño de tu
// cuenta: reclamar tu jugador desde otro dispositivo exige conocerlo.
// (Recordar quién sos en este dispositivo lo hace DataContext.registerMember.)

type Claimable = { id: string; name: string; hasEmail: boolean }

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
    setBusy(true)
    setError(null)
    try {
      await fn()
      if (!guiaVista()) navigate('/guia')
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
          {claiming ? <Avatar id={claiming.id} name={claiming.name} size={72} /> : <EmptyAvatar size={72} />}
          <h1 className="t-title-2">{claiming ? `Hola, ${claiming.name}` : 'Creá tu cuenta'}</h1>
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
        <div className="perfil-people" aria-busy="true" aria-label="Cargando">
          {Array.from({ length: 6 }, (_, i) => (
            <div className="perfil-person" key={i} aria-hidden>
              <Skeleton height={56} width={56} radius={28} />
              <Skeleton height={14} width={56} />
            </div>
          ))}
        </div>
      ) : (
        <div className="perfil-people">
          {list.map((p) => (
            <button type="button" key={p.id} className="perfil-person" onClick={() => pick(p)}>
              <Avatar id={p.id} name={p.name} size={56} />
              <span className="perfil-person__name">{p.name}</span>
            </button>
          ))}
          <button
            type="button"
            className="perfil-person perfil-person--new"
            onClick={() => {
              setError(null)
              setCreating(true)
            }}
          >
            <EmptyAvatar size={56} />
            <span className="perfil-person__name">Soy nuevo</span>
          </button>
        </div>
      )}
    </main>
  )
}
