import { useCallback, useRef, useState } from 'react'
import { useToast, type ToastOptions } from '../ui/Toast'

// Toda acción que escribe pasa por acá: un solo vuelo a la vez (sin doble
// toque), botón ocupado mientras guarda y error visible en vez de tragado.

export function errorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e)
  if (/failed to fetch|network|load failed/i.test(raw)) return 'Sin conexión. Probá de nuevo.'
  if (raw.includes('falta_sql_v9')) return 'Falta un paso en Supabase: correr schema-v9.sql'
  if (raw.includes('falta_sql_v10')) return 'Falta un paso en Supabase: correr schema-v10.sql'
  if (/duplicate key/i.test(raw)) return 'Ya estaba cargado. Actualizamos los datos.'
  if (/row-level security|permission denied/i.test(raw)) return 'No tenés permiso para hacer eso.'
  return 'No se pudo guardar. Probá de nuevo.'
}

export function useAction() {
  const { show } = useToast()
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)

  const run = useCallback(
    async <T>(fn: () => Promise<T>, success?: string | { message: string; opts?: ToastOptions }) => {
      if (inFlight.current) return undefined
      inFlight.current = true
      setBusy(true)
      try {
        const result = await fn()
        if (typeof success === 'string') show(success)
        else if (success) show(success.message, success.opts)
        return result
      } catch (e) {
        show(errorMessage(e), { tone: 'error' })
        return undefined
      } finally {
        inFlight.current = false
        setBusy(false)
      }
    },
    [show],
  )

  return { run, busy }
}
