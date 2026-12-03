import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from './Button'

// Panel que sube desde abajo, sobre <dialog> nativo: foco atrapado, Escape
// y tocar afuera cierran (salvo keepOpen: un panel con un borrador cargado
// se cierra solo con la X). Se monta solo cuando está abierto, en un portal en
// <body>: si la tarjeta que lo abrió cambia de lugar, el panel no se mueve
// (mover un <dialog> lo saca de la capa superior y queda tapado).

type SheetProps = {
  open: boolean
  onClose: () => void
  title?: ReactNode
  /** nombre accesible cuando el título no es texto plano */
  ariaLabel?: string
  children: ReactNode
  footer?: ReactNode
  /** hay un borrador cargado: rozar el fondo o Escape no lo cierran (se
   *  perdería todo lo escrito). Solo la X, que es un gesto deliberado. */
  keepOpen?: boolean
}

export function Sheet({ open, onClose, title, ariaLabel, children, footer, keepOpen = false }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const keepOpenRef = useRef(keepOpen)
  keepOpenRef.current = keepOpen

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // showModal enfoca el primer botón (cerrar). Mejor: el campo marcado con
      // autoFocus/data-autofocus, o el panel mismo (sin anillo de foco).
      const target = dialog.querySelector<HTMLElement>('[data-autofocus], [autofocus]')
      ;(target ?? dialog).focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  // por las dudas: si por algo dejó de ser modal, volver a mostrarlo arriba de todo
  useEffect(() => {
    const dialog = ref.current
    if (!open || !dialog || dialog.matches(':modal')) return
    if (dialog.open) dialog.close()
    dialog.showModal()
  })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const onCancel = (e: Event) => {
      e.preventDefault()
      if (!keepOpenRef.current) onCloseRef.current()
    }
    // tocar el fondo (el propio <dialog>, fuera del contenido) cierra
    const onClick = (e: MouseEvent) => {
      if (e.target === dialog && !keepOpenRef.current) onCloseRef.current()
    }
    // El navegador puede cerrar el <dialog> por su cuenta sin pasar por
    // "cancel" (Chrome deja frenar el cierre una sola vez: el segundo Escape o
    // "atrás" de Android lo cierra igual). React no se enteraba y el panel
    // desaparecía hasta el próximo dibujo. Con un borrador se vuelve a
    // mostrar; sin borrador, se cierra de verdad.
    const onNativeClose = () => {
      if (dialog.open || !dialog.isConnected) return // ya se volvió a mostrar, o lo cerró React
      if (keepOpenRef.current) dialog.showModal()
      else onCloseRef.current()
    }
    dialog.addEventListener('cancel', onCancel)
    dialog.addEventListener('click', onClick)
    dialog.addEventListener('close', onNativeClose)
    return () => {
      dialog.removeEventListener('cancel', onCancel)
      dialog.removeEventListener('click', onClick)
      dialog.removeEventListener('close', onNativeClose)
    }
  }, [open])

  if (!open) return null
  return createPortal(
    <dialog ref={ref} className="sheet" tabIndex={-1} aria-label={ariaLabel ?? (typeof title === 'string' ? title : undefined)}>
      <div className="sheet__grabber" aria-hidden />
      <div className="sheet__head">
        <div className="sheet__title">{title}</div>
        <IconButton icon={X} label="Cerrar" onClick={onClose} />
      </div>
      <div className="sheet__body">{children}</div>
      {footer && <div className="sheet__foot">{footer}</div>}
    </dialog>,
    document.body,
  )
}
