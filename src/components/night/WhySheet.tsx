import { CalendarCheck, Medal, ShieldAlert, Sparkles, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AVAILABILITY, dayTierLabel } from '../../lib/priority'
import { fmtShort } from '../../lib/format'
import { Avatar, ListRow, Sheet } from '../../ui'
import type { NightInfo } from './useNight'

// "¿Por qué está ahí?": los criterios de un jugador, sin prosa.

export function WhySheet({ night, playerId, onClose }: { night: NightInfo; playerId: string | null; onClose: () => void }) {
  if (!playerId) return null
  const s = night.scores[playerId]
  const name = night.names[playerId] ?? '?'
  const inCupo = night.lineup.cupo.indexOf(playerId)
  const inWait = night.lineup.espera.indexOf(playerId)
  const where = inCupo >= 0 ? `Juega · ${inCupo + 1}º` : inWait >= 0 ? `En espera · ${inWait + 1}º` : ''

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="row row--sm">
          <Avatar id={playerId} name={name} size={32} /> {name}
        </span>
      }
    >
      {s && (
        <div className="stack">
          <div className="t-subhead">{where}</div>
          <div className="card card--flush">
            <div className="list">
              {s.tierAbonado === 1 && (
                <ListRow leading={<UserRound size={20} />} title="Invitado" subtitle="Entra después de los abonados" />
              )}
              <ListRow
                leading={<CalendarCheck size={20} />}
                title={`Se anotó el ${dayTierLabel(s.dayTier)}`}
                subtitle="Antes gana"
              />
              <ListRow
                leading={<Sparkles size={20} />}
                title={`Puntaje ${s.score}`}
                subtitle={`Jugó ${s.played} · afuera ${s.out} · últimas ${AVAILABILITY.ventana} fechas`}
              />
              {s.penalty > 0 && (
                <ListRow
                  leading={<ShieldAlert size={20} className="t-negative" />}
                  title={`Penalización −${s.penalty}`}
                  subtitle="Por bajarse tarde o faltar"
                />
              )}
              <ListRow
                leading={<Medal size={20} />}
                title={s.lastOut ? `Último afuera: ${fmtShort(s.lastOut)}` : 'Nunca quedó afuera'}
                subtitle={`Desempate · después, ranking ${s.rankingPoints}`}
              />
            </div>
          </div>
          <Link to="/reglas" className="t-footnote t-center">
            Ver las reglas
          </Link>
        </div>
      )}
    </Sheet>
  )
}
