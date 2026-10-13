import { useEffect, useRef } from 'react'

// El <dialog> del Sheet enfoca su primer botón al abrirse (pisa autoFocus).
// Este efecto corre después (los efectos del hijo van primero) y deja el
// cursor al final del campo.
export function useFocusOnOpen<T extends HTMLInputElement>(open: boolean) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!open) return
    const el = ref.current
    if (!el) return
    el.focus()
    try {
      const end = el.value.length
      el.setSelectionRange(end, end)
    } catch {
      // tipos de input sin selección (email, number): alcanza con el foco
    }
  }, [open])
  return ref
}
