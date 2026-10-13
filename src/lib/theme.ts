import { useSyncExternalStore } from 'react'

// Apariencia de la app, por dispositivo. Claro por defecto (pedido de Ian);
// "Automático" sigue al sistema. Se aplica como data-theme en <html> (los
// tokens oscuros viven en :root[data-theme='dark']). index.html repite esta
// lógica en línea para que no haya un destello claro antes de cargar.

export type ThemePref = 'light' | 'dark' | 'system'

const KEY = 'padel.theme'
const THEME_COLOR = { light: '#f2f2f4', dark: '#0b0b0c' } as const
const listeners = new Set<() => void>()

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'dark' || v === 'system') return v
  } catch {
    // sin almacenamiento (modo privado): claro
  }
  return 'light'
}

function systemDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
}

export function applyTheme(pref: ThemePref = getThemePref()): void {
  const resolved = pref === 'system' ? (systemDark() ? 'dark' : 'light') : pref
  document.documentElement.dataset.theme = resolved
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[resolved])
}

export function setThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(KEY, pref)
  } catch {
    // se aplica igual, solo que no se recuerda
  }
  applyTheme(pref)
  listeners.forEach((l) => l())
}

/** al arrancar: aplica la preferencia y sigue al sistema si está en "Automático" */
export function initTheme(): void {
  applyTheme()
  if (typeof matchMedia === 'function') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getThemePref() === 'system') applyTheme('system')
    })
  }
}

export function useThemePref(): ThemePref {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getThemePref,
    () => 'light',
  )
}
