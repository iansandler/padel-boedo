import { useCallback, useState } from 'react'
import { errorMessage, useAction } from '../../lib/useAction'

// useAction para acciones dentro de un panel. Los paneles son <dialog> modales
// (capa superior): el toast queda detrás y un error no se vería. Por eso el
// error también se devuelve para mostrarlo en el panel, y `go` dice si salió bien.

export function useSheetAction() {
  const { run, busy } = useAction()
  const [error, setError] = useState<string | null>(null)

  const go = useCallback(
    async (fn: () => Promise<unknown>, success: string): Promise<boolean> => {
      setError(null)
      const ok = await run(async () => {
        try {
          await fn()
        } catch (e) {
          setError(errorMessage(e))
          throw e
        }
        return true
      }, success)
      return ok === true
    },
    [run],
  )

  return { go, busy, error }
}
