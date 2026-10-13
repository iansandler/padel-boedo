// Compartir al grupo de WhatsApp: el texto armado + link a la fecha.
// navigator.share abre el selector nativo (WhatsApp incluido); si no hay,
// se copia al portapapeles.

export const APP_URL = 'https://padel-boedo.vercel.app'

export async function shareText(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'cancelled'
  }
}
