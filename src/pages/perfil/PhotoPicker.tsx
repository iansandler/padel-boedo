import { useEffect, useRef, type ChangeEvent } from 'react'
import { useData } from '../../context/DataContext'
import { squarePhoto } from '../../lib/photo'
import type { Player } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { Avatar, Button, useToast } from '../../ui'

// Foto de perfil de un jugador (la propia en Perfil, la de cualquiera en
// Jugadores). WhatsApp no tiene una API para traerla: se elige de la galería
// del teléfono (WhatsApp deja guardar la foto de un contacto). Se guarda al
// elegirla, sin esperar el "Guardar" del panel.
//
// Mientras sube, el panel no deja guardar otra cosa del mismo jugador (y al
// revés): cada guardado escribe el jugador entero, así que el que termina
// último pisaría el nombre o el "Activo" del otro con lo que había antes.

export function PhotoPicker({
  player,
  me,
  hint,
  disabled = false,
  onBusyChange,
}: {
  player: Player
  me?: boolean
  hint?: string
  /** el panel está guardando otro dato del jugador */
  disabled?: boolean
  /** para que el panel apague sus otros guardados mientras sube la foto */
  onBusyChange?: (busy: boolean) => void
}) {
  const { setPlayerPhoto } = useData()
  const { show } = useToast()
  const pick = useAction()
  const remove = useAction()
  const inputRef = useRef<HTMLInputElement>(null)
  const hasPhoto = Boolean(player.photoUrl)
  const busy = pick.busy || remove.busy

  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // vaciar: elegir la misma foto otra vez tiene que volver a disparar el cambio
    e.target.value = ''
    if (!file) return
    const ok = await pick.run(async () => {
      let photo: Blob
      try {
        photo = await squarePhoto(file)
      } catch {
        // no es un error de guardado: la foto no se pudo abrir (ej. HEIC en una compu)
        show('No se pudo abrir esa foto. Probá con otra.', { tone: 'error' })
        return false
      }
      await setPlayerPhoto(player.id, photo)
      return true
    })
    if (ok) show('Foto guardada')
  }

  return (
    <div className="stack stack--sm">
      <span className="field__label">Foto</span>
      <div className="perfil-photo">
        <Avatar id={player.id} name={player.name} size={64} me={me} />
        <div className="perfil-photo__actions">
          <Button size="sm" loading={pick.busy} disabled={busy || disabled} onClick={() => inputRef.current?.click()}>
            {hasPhoto ? 'Cambiar foto' : 'Elegir foto'}
          </Button>
          {hasPhoto && (
            <Button
              variant="subtle"
              size="sm"
              loading={remove.busy}
              disabled={busy || disabled}
              onClick={() => void remove.run(() => setPlayerPhoto(player.id, null), 'Foto sacada')}
            >
              Sacar foto
            </Button>
          )}
        </div>
        {/* oculto a la vista pero no display:none: algunos Safari no abren la galería si no */}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void onFile(e)}
        />
      </div>
      {hint && <p className="t-footnote">{hint}</p>}
    </div>
  )
}
