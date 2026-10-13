/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

// Avisos cortos al pie ("Anotado · 3º", "Te bajaste · Deshacer", errores).
// Un solo toast a la vez: el nuevo reemplaza al anterior.

export type ToastTone = 'ok' | 'error' | 'info'

export type ToastOptions = {
  tone?: ToastTone
  action?: { label: string; onClick: () => void }
  durationMs?: number
}

type ToastState = { id: number; message: string } & ToastOptions

type ToastContextValue = { show: (message: string, opts?: ToastOptions) => void }

// Los paneles son <dialog> modales (capa superior del navegador): un toast
// común quedaría tapado. Como popover se muestra en la capa superior, arriba
// del panel abierto.
function showInTopLayer(el: HTMLDivElement | null) {
  if (!el || typeof el.showPopover !== 'function') return
  try {
    if (!el.matches(':popover-open')) el.showPopover()
  } catch {
    // navegador sin popover: queda como un toast fijo común
  }
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null)
  const seq = useRef(0)

  const show = useCallback((message: string, opts: ToastOptions = {}) => {
    seq.current += 1
    setToast({ id: seq.current, message, ...opts })
  }, [])

  useEffect(() => {
    if (!toast) return
    const ms = toast.durationMs ?? (toast.action ? 5000 : toast.tone === 'error' ? 4500 : 2500)
    const t = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), ms)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast && (
        <div
          ref={showInTopLayer}
          popover="manual"
          className={`toast toast-${toast.tone ?? 'ok'}`}
          role="status"
          aria-live="polite"
          key={toast.id}
        >
          <span>{toast.message}</span>
          {toast.action && (
            <button
              className="toast-action"
              onClick={() => {
                toast.action?.onClick()
                setToast(null)
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>')
  return ctx
}
