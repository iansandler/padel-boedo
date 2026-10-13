// La guía se muestra una sola vez por dispositivo (después de entrar por
// primera vez). Se puede volver a ver desde Perfil → Guía rápida.
export const GUIA_VISTA_KEY = 'pp-guia-vista'

export function guiaVista(): boolean {
  try {
    return localStorage.getItem(GUIA_VISTA_KEY) !== null
  } catch {
    return true // storage bloqueado: no insistir con la guía
  }
}

export function markGuiaVista(): void {
  try {
    localStorage.setItem(GUIA_VISTA_KEY, '1')
  } catch {
    // storage lleno o bloqueado: la guía es un extra
  }
}
