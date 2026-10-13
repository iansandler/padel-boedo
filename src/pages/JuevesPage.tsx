import { CalendarDays, CloudRain, Hourglass, Info, Lock, Trophy } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { NightCard } from '../components/night/NightCard'
import { teamName } from '../components/night/useNight'
import { useData } from '../context/DataContext'
import { dayDiff, todayAR } from '../lib/dates'
import { fmtDay, fmtShort, monthName } from '../lib/format'
import { isThursdayEvent, lastNight, matchesOfNight, nextNight, pendingNights } from '../lib/night'
import { mondayOf } from '../lib/priority'
import { effectiveDate, matchWinner, monthOf } from '../lib/types'
import { Button, Card, EmptyState, IconButton, ListRow, Notice, PageHeader, Section } from '../ui'
import '../styles/night.css'

// Jueves: la noche que importa arriba (la que falta cargar, la de esta
// semana o la última jugada), y debajo lo que viene y lo que pasó.

export function JuevesPage() {
  const { events, signups, matches, group, abonoMonths, players } = useData()
  const navigate = useNavigate()
  const today = todayAR()
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]))

  if (group?.abonoWeekday == null) {
    return (
      <main className="page">
        <PageHeader title="Jueves" />
        <EmptyState
          icon={CalendarDays}
          title="Elegí el día del abono"
          body="Las fechas se crean solas."
          action={
            <Button variant="primary" onClick={() => navigate('/perfil')}>
              Elegir día
            </Button>
          }
        />
      </main>
    )
  }

  // sin cerrar: las de la última semana como tarjeta; las más viejas, en una lista
  const allPending = pendingNights(events, signups, matches, today)
  const pending = allPending.filter((e) => dayDiff(today, effectiveDate(e)) <= 7)
  const olderPending = allPending.filter((e) => dayDiff(today, effectiveDate(e)) > 7)
  const next = nextNight(events, today)
  const last = lastNight(events, today)
  const lastFirst = last && !pending.some((e) => e.id === last.id) && dayDiff(today, effectiveDate(last)) <= 3
  const lastLater = last && !lastFirst && !pending.some((e) => e.id === last.id)

  const cards = [...pending, ...(lastFirst ? [last] : []), ...(next ? [next] : []), ...(lastLater ? [last] : [])]
  const shown = new Set([...cards, ...olderPending].map((e) => e.id))
  const upcoming = events
    .filter((e) => isThursdayEvent(e) && !shown.has(e.id) && effectiveDate(e) >= today && e.status !== 'jugada')
    .sort((a, b) => effectiveDate(a).localeCompare(effectiveDate(b)))
  const results = events
    .filter((e) => isThursdayEvent(e) && !shown.has(e.id) && e.status === 'jugada' && effectiveDate(e) < today)
    .sort((a, b) => effectiveDate(b).localeCompare(effectiveDate(a)))
    .slice(0, 3)

  // el mes de la próxima fecha sin configurar: todos quedarían como invitados
  const nextMonth = next ? monthOf(next.date) : null
  const cfg = nextMonth ? abonoMonths.find((m) => m.month === nextMonth) : undefined
  const needsConfig = nextMonth && (!cfg || cfg.memberIds.length === 0 || !cfg.cost)

  return (
    <main className="page">
      <PageHeader
        title="Jueves"
        subtitle={group.name}
        actions={<IconButton icon={Info} label="Reglas" onClick={() => navigate('/reglas')} />}
      />

      {needsConfig && (
        <Notice>
          <div className="row spread">
            <span>Falta configurar {monthName(nextMonth)}</span>
            <Button variant="tertiary" size="sm" onClick={() => navigate('/plata')}>
              Configurar
            </Button>
          </div>
        </Notice>
      )}

      {/* una sola lista con claves estables: si una tarjeta cambia de lugar
          (p. ej. al cargar el resultado), React la conserva con su panel abierto */}
      {cards.map((e) => (
        <NightCard key={e.id} event={e} />
      ))}

      {olderPending.length > 0 && (
        <Section title="Sin cerrar">
          <Card flush>
            <div className="list">
              {olderPending.map((e) => (
                <ListRow
                  key={e.id}
                  leading={
                    <span className="list-icon">
                      <Hourglass size={18} />
                    </span>
                  }
                  title={fmtDay(effectiveDate(e))}
                  subtitle="¿Se jugó? Falta cerrarla"
                  chevron
                  to={`/fecha/${e.date}`}
                />
              ))}
            </div>
          </Card>
        </Section>
      )}

      {upcoming.length > 0 && (
        <Section title="Próximas">
          <Card flush>
            <div className="list">
              {upcoming.map((e) => {
                const day = effectiveDate(e)
                const n = signups.filter((s) => s.eventId === e.id && s.status === 'anotado').length
                const locked = e.kind === 'abono' && today < mondayOf(e.date)
                return (
                  <ListRow
                    key={e.id}
                    leading={
                      <span className="list-icon">
                        {e.status === 'cancelada' ? <CloudRain size={18} /> : locked ? <Lock size={18} /> : <CalendarDays size={18} />}
                      </span>
                    }
                    title={fmtDay(day)}
                    subtitle={
                      e.status === 'cancelada'
                        ? 'Suspendida'
                        : locked
                          ? `Abre el lun ${fmtShort(mondayOf(e.date))}`
                          : n
                            ? `${n} anotado${n === 1 ? '' : 's'}`
                            : 'Inscripción abierta'
                    }
                    chevron
                    to={`/fecha/${e.date}`}
                  />
                )
              })}
            </div>
          </Card>
        </Section>
      )}

      {results.length > 0 && (
        <Section
          title="Últimos resultados"
          action={
            <Button variant="tertiary" size="sm" onClick={() => navigate('/ranking?vista=partidos')}>
              Ver todos
            </Button>
          }
        >
          <Card flush>
            <div className="list">
              {results.map((e) => {
                const m = matchesOfNight(e, matches)[0]
                const w = m ? matchWinner(m.sets) : null
                const subtitle = m
                  ? `${w === 'draw' ? 'Empate' : `Ganaron ${teamName(w === 'A' ? m.teamA : m.teamB, names)}`} · ${m.sets
                      .map((s) => (w === 'B' ? `${s.b}-${s.a}` : `${s.a}-${s.b}`))
                      .join(' ')}`
                  : e.venue
                    ? `En ${e.venue}`
                    : 'Sin resultado'
                return (
                  <ListRow
                    key={e.id}
                    leading={
                      <span className="list-icon">
                        <Trophy size={18} />
                      </span>
                    }
                    title={fmtDay(effectiveDate(e))}
                    subtitle={subtitle}
                    chevron
                    to={`/fecha/${e.date}`}
                  />
                )
              })}
            </div>
          </Card>
        </Section>
      )}
    </main>
  )
}
