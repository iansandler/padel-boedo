import { CalendarX } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { NightCard } from '../components/night/NightCard'
import { useData } from '../context/DataContext'
import { fmtDayShort } from '../lib/format'
import { isThursdayEvent } from '../lib/night'
import { effectiveDate } from '../lib/types'
import { EmptyState, PageHeader } from '../ui'
import '../styles/night.css'

// /fecha/:date — link directo a una fecha (lo que se comparte por WhatsApp).
// El título es el día (el real, si se movió); la tarjeta no lo repite.
export function FechaPage() {
  const { date = '' } = useParams()
  const { events } = useData()
  const event =
    events.find((e) => isThursdayEvent(e) && e.date === date) ??
    events.find((e) => isThursdayEvent(e) && e.playDate === date)

  return (
    <main className="page">
      <PageHeader back="/" title={event ? fmtDayShort(effectiveDate(event)) : 'Fecha'} />
      {event ? (
        <NightCard event={event} showTitle={false} />
      ) : (
        <EmptyState icon={CalendarX} title="No encontramos esa fecha" body="Puede que todavía no se haya creado." />
      )}
    </main>
  )
}
