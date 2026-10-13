import { useCallback } from 'react'
import { useData } from '../../context/DataContext'
import type { Match } from '../../lib/types'
import { useAction } from '../../lib/useAction'

/** borrar un partido con "Deshacer" en el aviso (vuelve a guardarlo tal cual) */
export function useDeleteMatch() {
  const { deleteMatch, saveMatch } = useData()
  const { run, busy } = useAction()
  const { run: runUndo } = useAction()

  const remove = useCallback(
    async (m: Match): Promise<boolean> => {
      const ok = await run(
        async () => {
          await deleteMatch(m.id)
          return true
        },
        {
          message: 'Partido borrado',
          opts: {
            action: { label: 'Deshacer', onClick: () => void runUndo(() => saveMatch(m), 'Partido recuperado') },
          },
        },
      )
      return ok === true
    },
    [run, runUndo, deleteMatch, saveMatch],
  )

  return { remove, busy }
}
