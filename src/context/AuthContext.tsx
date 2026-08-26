/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../store/supabaseClient'

// Identidad invisible: sesión anónima automática, sin OTP ni contraseñas.
// La cuenta vive en el dispositivo; al cambiar de celular se entra de nuevo
// y se reclama el jugador propio (la historia se conserva).
type AuthContextValue = {
  ready: boolean
  isLocal: boolean
  hasSession: boolean
  userId: string | null
  authError: string | null
  deleteAccount: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const LOCAL_USER_ID = 'local-user'

export function AuthProvider({ children }: { children: ReactNode }) {
  const isLocal = supabase === null
  const [ready, setReady] = useState(isLocal)
  const [userId, setUserId] = useState<string | null>(isLocal ? LOCAL_USER_ID : null)
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    const ensure = async () => {
      // crear la sesión invisible con reintentos: un corte de red momentáneo
      // no puede dejar la app rota hasta una recarga manual
      let lastError = 'Error de sesión'
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        try {
          const { data } = await supabase!.auth.getSession()
          let session = data.session
          if (!session) {
            const { data: anon, error } = await supabase!.auth.signInAnonymously()
            if (error) throw new Error(error.message)
            session = anon.session
          }
          if (!cancelled) {
            setUserId(session?.user.id ?? null)
            setReady(true)
          }
          return
        } catch (e) {
          lastError = e instanceof Error ? e.message : 'Error de sesión'
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
        }
      }
      if (!cancelled) {
        setAuthError(lastError)
        setReady(true)
      }
    }
    void ensure()
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
      setUserId(session?.user.id ?? null)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  const deleteAccount = useCallback(async () => {
    if (!supabase) return
    const { error } = await supabase.rpc('delete_account')
    if (error) throw new Error(error.message)
    await supabase.auth.signOut()
    window.location.assign('/')
  }, [])

  return (
    <AuthContext.Provider
      value={{
        ready,
        isLocal,
        hasSession: isLocal || userId !== null,
        userId,
        authError,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
