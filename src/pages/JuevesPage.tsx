import { Info } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { NightCard, type NightCardMode } from '../components/night/NightCard'
import { nightLineup, teamName } from '../components/night/useNight'
import { useData } from '../context/DataContext'
import { dayDiff, shiftMonth, todayAR } from '../lib/dates'
import { fmtShort, fmtWeekday, joinNames, monthName } from '../lib/format'
import { isThursdayEvent, lastNight, matchesOfNight, nextNight, pendingNights } from '../lib/night'
import { mondayOf } from '../lib/priority'
import { effectiveDate, matchWinner, monthOf, type PadelEvent } from '../lib/types'
import {
  Button,
  Card,
  DateTile,
  EmptyState,
  IconButton,
  ListRow,
  Notice,
  PageHeader,
  Section,
  Status,
} from '../ui'
import '../styles/night.css'

// Registro: la próxima fecha SIEMPRE primero (es a lo que se entra: anotarse y
// ver si juego). Arriba, como franja, una noche que jugué y nadie cerró; la
// última jugada, chica, debajo. Las sin cerrar de otros, al final en lista.
// En las listas el título es el dato (estado, quiénes, ganadores): el día ya
// lo dice el DateTile.

/** la fecha dicha para lectores de pantalla: el DateTile es solo visual */
const spokenDay = (d: string) => `${Number(d.slice(8))} de ${monthName(monthOf(d))}`

/** va adelante del título de cada fila con DateTile */
function SpokenDate({ day }: { day: string }) {
  return (
    <span className="sr-only">
      {fmtWeekday(day)} {spokenDay(day)}:{' '}
    </span>
  )
}

export function JuevesPage() {
  const data = useData()
  const { events, signups, matches, group, abonoMonths, players, myPlayerId } = data
  const navigate = useNavigate()
  // franjas vistas en esta visita: al guardar el resultado la noche deja de
  // estar pendiente, pero su tarjeta sigue (chica) y el panel llega a "Resultado guardado"
  const [stripIds, setStripIds] = useState<string[]>([])
  const today = todayAR()
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const next = nextNight(events, today)
  const last = lastNight(events, today)

  if (group?.abonoWeekday == null) {
    return (
      <main className="page">
        <PageHeader title="Registro" />
        <EmptyState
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

  // sin cerrar: si estuve en la lista (última semana), franja arriba; si no, a la lista del final
  const allPending = pendingNights(events, signups, matches, today)
  const iPlayed = (e: PadelEvent) =>
    myPlayerId !== null &&
    dayDiff(today, effectiveDate(e)) <= 7 &&
    nightLineup(e, data).lineup.cupo.includes(myPlayerId)
  const strips = allPending.filter(iPlayed)
  const otherPending = allPending.filter((e) => !strips.includes(e))
  const withResult = otherPending.filter((e) => matchesOfNight(e, matches).length > 0)
  const newStrips = strips.filter((e) => !stripIds.includes(e.id))
  if (newStrips.length > 0) setStripIds([...stripIds, ...newStrips.map((e) => e.id)])

  // una sola lista con claves estables: si una noche cambia de modo (la
  // franja pasa a "jugada" al guardar el resultado), React la conserva con su panel abierto
  const cards: { event: PadelEvent; mode: NightCardMode }[] = [
    ...strips.map((event) => ({ event, mode: 'strip' as const })),
    ...(next ? [{ event: next, mode: 'full' as const }] : []),
    ...(last && last.id !== next?.id ? [{ event: last, mode: 'compact' as const }] : []),
  ]
  // una franja ya cerrada en esta visita que no quedó como "la última": sigue, chica, al final
  const inCards = new Set(cards.map((c) => c.event.id))
  for (const event of events)
    if (stripIds.includes(event.id) && !inCards.has(event.id) && !otherPending.includes(event))
      cards.push({ event, mode: 'compact' })
  const shown = new Set([...cards.map((c) => c.event.id), ...otherPending.map((e) => e.id)])
  // las 2 primeras y, más adelante, solo las que cambiaron (suspendida, otro día, partido extra)
  const upcoming = events
    .filter((e) => isThursdayEvent(e) && !shown.has(e.id) && effectiveDate(e) >= today && e.status !== 'jugada')
    .sort((a, b) => effectiveDate(a).localeCompare(effectiveDate(b)))
    .filter((e, i) => i < 2 || e.status === 'cancelada' || e.playDate || e.recovers)
  const results = events
    .filter((e) => isThursdayEvent(e) && !shown.has(e.id) && e.status === 'jugada' && effectiveDate(e) < today)
    .sort((a, b) => effectiveDate(b).localeCompare(effectiveDate(a)))
    .slice(0, 3)

  // el mes de la próxima fecha sin configurar: la plata no se puede repartir
  const nextMonth = next ? monthOf(next.date) : null
  const cfg = nextMonth ? abonoMonths.find((m) => m.month === nextMonth) : undefined
  const needsConfig = nextMonth && (!cfg || cfg.memberIds.length === 0 || !cfg.cost)
  // copiar solo del mes inmediato anterior: es lo que Plata copia con ?config=copiar
  const prevConfigured = nextMonth
    ? abonoMonths.find((m) => m.month === shiftMonth(nextMonth, -1) && m.memberIds.length > 0 && m.cost > 0)
    : undefined

  const dayName = (e: PadelEvent) => (e.recovers ? 'Partido extra' : fmtWeekday(effectiveDate(e)))

  return (
    <main className="page">
      <PageHeader
        title="Registro"
        subtitle={group.name}
        actions={<IconButton icon={Info} label="Reglas" onClick={() => navigate('/reglas')} />}
      />

      {needsConfig && (
        <Notice>
          <div className="row spread">
            <span>Falta configurar {monthName(nextMonth)}</span>
            {prevConfigured ? (
              <Button variant="tertiary" size="sm" onClick={() => navigate('/plata?config=copiar')}>
                Igual que {monthName(prevConfigured.month)}
              </Button>
            ) : (
              <Button variant="tertiary" size="sm" onClick={() => navigate('/plata?config=1')}>
                Configurar
              </Button>
            )}
          </div>
        </Notice>
      )}

      {/* avisar al grupo: el ícono de compartir de cada tarjeta y los "Avisar" de cada acción */}
      {cards.map(({ event, mode }) => (
        <NightCard key={event.id} event={event} mode={mode} />
      ))}

      {/* una noche con el partido ya cargado no "falta el resultado": falta
          confirmar quién jugó (las que el partido explica se cierran solas) */}
      {otherPending.length > 0 && (
        <Section title={withResult.length > 0 ? 'Sin cerrar' : 'Falta el resultado'}>
          <Card flush>
            <div className="list">
              {otherPending.map((e) => {
                const day = effectiveDate(e)
                const who = joinNames(nightLineup(e, data).lineup.cupo.map((id) => names[id] ?? '?'))
                // con el título "Falta el resultado" cada fila no lo repite
                const state = withResult.includes(e)
                  ? 'Falta confirmar'
                  : withResult.length > 0
                    ? 'Falta el resultado'
                    : undefined
                return (
                  <ListRow
                    key={e.id}
                    avatar
                    leading={<DateTile date={day} />}
                    title={
                      <>
                        <SpokenDate day={day} />
                        {who || dayName(e)}
                      </>
                    }
                    subtitle={state}
                    chevron
                    to={`/fecha/${e.date}`}
                  />
                )
              })}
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
                const state =
                  e.status === 'cancelada' ? (
                    <Status tone="warning">Suspendida</Status>
                  ) : locked ? (
                    `Anotarse desde el lun ${fmtShort(mondayOf(e.date))}`
                  ) : n ? (
                    `${n} anotado${n === 1 ? '' : 's'}`
                  ) : (
                    'Inscripción abierta'
                  )
                // solo lo que cambió: una fecha movida (el tile muestra el día real) o un partido extra
                const changed =
                  [e.playDate && `Era el ${fmtShort(e.date)}`, e.recovers && 'Partido extra'].filter(Boolean).join(' · ') ||
                  undefined
                return (
                  <ListRow
                    key={e.id}
                    avatar
                    leading={<DateTile date={day} muted={e.status === 'cancelada'} />}
                    title={
                      <>
                        <SpokenDate day={day} />
                        {state}
                      </>
                    }
                    subtitle={changed}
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
                const day = effectiveDate(e)
                const m = matchesOfNight(e, matches)[0]
                const w = m ? matchWinner(m.sets) : null
                let title = e.venue ? `En ${e.venue}` : 'Sin resultado'
                let subtitle: string | undefined
                let score: string | undefined
                if (m) {
                  // el marcador, desde el ganador
                  score = m.sets.map((s) => (w === 'B' ? `${s.b}-${s.a}` : `${s.a}-${s.b}`)).join(' ')
                  if (w === 'draw') {
                    title = 'Empate'
                    subtitle = `${teamName(m.teamA, names)} vs ${teamName(m.teamB, names)}`
                  } else {
                    // los ganadores solos en el título: no se cortan al lado del marcador
                    title = teamName(w === 'A' ? m.teamA : m.teamB, names)
                    subtitle = `le ganaron a ${teamName(w === 'A' ? m.teamB : m.teamA, names)}`
                  }
                }
                return (
                  <ListRow
                    key={e.id}
                    avatar
                    leading={<DateTile date={day} />}
                    title={
                      <>
                        <SpokenDate day={day} />
                        {title}
                      </>
                    }
                    subtitle={subtitle}
                    trailing={score && <span className="num">{score}</span>}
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
