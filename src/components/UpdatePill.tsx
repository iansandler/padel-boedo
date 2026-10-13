import { RefreshCw } from 'lucide-react'
import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '../ui'

// Cuando hay una versión nueva publicada, la app lo avisa arriba y se
// actualiza con un toque (sin recargar sola en medio de una carga).
const CHECK_EVERY_MS = 30 * 60_000

export function UpdatePill() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      setInterval(() => void registration.update(), CHECK_EVERY_MS)
    },
  })

  // al volver a la app, buscar versión nueva
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void navigator.serviceWorker?.getRegistration().then((r) => r?.update())
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  if (!needRefresh) return null
  return (
    <div className="update-pill" role="status">
      <span>Nueva versión</span>
      <Button variant="primary" size="sm" icon={RefreshCw} onClick={() => void updateServiceWorker(true)}>
        Actualizar
      </Button>
    </div>
  )
}
