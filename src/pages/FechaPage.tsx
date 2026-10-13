import { CalendarX } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { NightCard } from '../components/night/NightCard'
import { useData } from '../context/DataContext'
import { fmtDayName } from '../lib/format'
import { isThursdayEvent } from '../lib/night'
import { EmptyState, PageHeader } from '../ui'
import '../styles/night.css'

const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(d + 'T12:00:00').getTime())

// /fecha/:date — link directo a una fecha (lo que se comparte por WhatsApp)
export function FechaPage() {
  const { date = '' } = useParams()
  const { events } = useData()
  const event =
    events.find((e) => isThursdayEvent(e) && e.date === date) ??
    events.find((e) => isThursdayEvent(e) && e.playDate === date)

  return (
    <main className="page">
      <PageHeader back="/" title={validDate(event?.playDate ?? date) ? fmtDayName(event?.playDate ?? date) : 'Fecha'} />
      {event ? (
        <NightCard event={event} />
      ) : (
        <EmptyState icon={CalendarX} title="No encontramos esa fecha" body="Puede que todavía no se haya creado." />
      )}
    </main>
  )
}
