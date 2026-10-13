import { X } from 'lucide-react'
import { useReducer } from 'react'
import { useData } from '../../context/DataContext'
import { addDays, todayAR } from '../../lib/dates'
import { matchesOfNight } from '../../lib/night'
import { mondayOf } from '../../lib/priority'
import { shareText } from '../../lib/share'
import { effectiveDate, type PadelEvent } from '../../lib/types'
import { Button, IconButton, useToast } from '../../ui'
import { nightLineup, nightShareText, type NightInfo } from './useNight'

// "Para el grupo": no hay notificaciones, así que el mensaje de WhatsApp ES
// el aviso. Una sola línea con el que toca hoy (abrió la lista, la lista
// está completa, el resultado) y "Mandar", al pie de la tarjeta de esa fecha.
// Mandado o descartado, no vuelve en este dispositivo (cada aviso, una vez por fecha).

export type NudgeType = 'abrio' | 'armada' | 'resultado'

const key = (eventId: string, type: NudgeType) => `pp-aviso:${eventId}:${type}`

// sin almacenamiento (modo privado) el aviso se oculta al menos en esta visita
const handledHere = new Set<string>()

function wasHandled(eventId: string, type: NudgeType): boolean {
  const k = key(eventId, type)
  if (handledHere.has(k)) return true
  try {
    return localStorage.getItem(k) !== null
  } catch {
    return false
  }
}

function markHandled(eventId: string, type: NudgeType): void {
  const k = key(eventId, type)
  handledHere.add(k)
  try {
    localStorage.setItem(k, new Date().toISOString())
  } catch {
    // queda en handledHere
  }
}

type Nudge = { event: PadelEvent; type: NudgeType }

/**
 * El aviso que toca hoy, el primero que aplica y no se mandó ni descartó:
 * - el lunes en que abre la lista de la próxima fecha;
 * - entre el martes y la víspera, si la lista está completa;
 * - el día después de una noche cerrada con resultado.
 */
function pickNudge(next: PadelEvent | undefined, last: PadelEvent | undefined, data: ReturnType<typeof useData>): Nudge | null {
  const today = todayAR()
  if (next && next.kind === 'abono') {
    const monday = mondayOf(next.date)
    if (today === monday && !wasHandled(next.id, 'abrio')) return { event: next, type: 'abrio' }
    if (
      today > monday &&
      today < effectiveDate(next) &&
      !wasHandled(next.id, 'armada') &&
      nightLineup(next, data).lineup.cupo.length >= next.cupos
    )
      return { event: next, type: 'armada' }
  }
  if (
    last &&
    last.status === 'jugada' &&
    today === addDays(effectiveDate(last), 1) &&
    !wasHandled(last.id, 'resultado') &&
    matchesOfNight(last, data.matches).length > 0
  )
    return { event: last, type: 'resultado' }
  return null
}

/** a lo sumo un aviso (va en la tarjeta de su fecha); al mandarlo o descartarlo se vuelve a elegir */
// eslint-disable-next-line react-refresh/only-export-components
export function useShareNudge(
  next: PadelEvent | undefined,
  last: PadelEvent | undefined,
): { nudge: Nudge | null; done: () => void } {
  const data = useData()
  const [, repick] = useReducer((n: number) => n + 1, 0)
  return { nudge: pickNudge(next, last, data), done: repick }
}

// la tarjeta ya dice la fecha: el texto no repite el día
const TEXT: Record<NudgeType, string> = {
  abrio: 'Abrió la lista: avisale al grupo',
  armada: 'Lista completa: avisale al grupo',
  resultado: 'Resultado cargado: avisale al grupo',
}

export function NudgeLine({ night, type, onDone }: { night: NightInfo; type: NudgeType; onDone: () => void }) {
  const { events, abonoMonths } = useData()
  const { show } = useToast()

  const dismiss = () => {
    markHandled(night.event.id, type)
    onDone()
  }

  const send = async () => {
    const r = await shareText(nightShareText(night, events, abonoMonths))
    if (r === 'cancelled') return // no se mandó: el aviso sigue
    if (r === 'copied') show('Copiado para pegar en WhatsApp')
    dismiss()
  }

  return (
    <div className="night-nudge" role="note" aria-label="Para el grupo">
      <span className="night-nudge__text truncate">{TEXT[type]}</span>
      <Button variant="tertiary" size="sm" aria-label="Mandar aviso al grupo" onClick={() => void send()}>
        Mandar
      </Button>
      <IconButton icon={X} label="Descartar aviso" size={18} onClick={dismiss} />
    </div>
  )
}
