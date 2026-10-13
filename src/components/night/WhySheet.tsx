import { Link } from 'react-router-dom'
import { AVAILABILITY, dayTierLabel } from '../../lib/priority'
import { fmtShort } from '../../lib/format'
import { Card, ListRow, Sheet, Status } from '../../ui'
import type { NightInfo } from './useNight'

// "¿Por qué está ahí?": los criterios de un jugador, en el orden en que
// deciden, como filas dato/valor (sin prosa ni íconos).

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function WhySheet({ night, playerId, onClose }: { night: NightInfo; playerId: string | null; onClose: () => void }) {
  if (!playerId) return null
  const s = night.scores[playerId]
  const name = night.names[playerId] ?? '?'
  const inCupo = night.lineup.cupo.indexOf(playerId)
  const inWait = night.lineup.espera.indexOf(playerId)

  return (
    <Sheet open onClose={onClose} title={name}>
      {s && (
        <div className="stack">
          {inCupo >= 0 ? (
            <Status tone="positive" large>
              Juega · {inCupo + 1}º
            </Status>
          ) : (
            inWait >= 0 && (
              <Status tone="warning" large>
                En espera · {inWait + 1}º
              </Status>
            )
          )}
          <Card flush>
            <div className="list">
              <ListRow
                title="Categoría"
                subtitle={s.tierAbonado === 1 ? 'Entra después de los abonados' : undefined}
                trailing={s.tierAbonado === 1 ? 'Invitado' : 'Abonado'}
              />
              <ListRow title="Se anotó" subtitle="El que se anota antes entra primero" trailing={cap(dayTierLabel(s.dayTier))} />
              <ListRow
                title="Prioridad"
                subtitle={`Últimas ${AVAILABILITY.ventana}: jugó ${s.played}, quedó afuera ${s.out}`}
                trailing={<span className="num t-strong">{s.score}</span>}
              />
              {s.penalty > 0 && (
                <ListRow
                  title="Penalización"
                  subtitle="Por bajarse tarde o faltar"
                  trailing={<span className="num t-negative">−{s.penalty}</span>}
                />
              )}
              <ListRow
                title="Última vez afuera"
                subtitle="Si empatan, entra el más reciente"
                trailing={<span className="num">{s.lastOut ? fmtShort(s.lastOut) : 'Nunca'}</span>}
              />
            </div>
          </Card>
          <Link to="/reglas" className="t-footnote t-center">
            Ver las reglas
          </Link>
        </div>
      )}
    </Sheet>
  )
}
