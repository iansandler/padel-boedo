import { MIN_TOGETHER } from '../lib/analysis'
import { BADGE_TITLE, MIN_PRESENTE, MIN_RACHA } from '../lib/badges'
import { AVAILABILITY } from '../lib/priority'
import { Bullets, InfoCard, InfoPage } from './perfil/InfoPage'

// Las reglas del grupo, públicas: la app las aplica sola. Los números de la
// disponibilidad salen de lib/priority.ts (si cambian allá, cambian acá).

function signed(n: number): string {
  if (n > 0) return `+${n}`
  if (n < 0) return `−${Math.abs(n)}`
  return '0'
}

// como un extracto: a favor en verde, en contra en rojo, el 0 apagado
function pointsClass(n: number): string {
  if (n > 0) return 't-strong t-positive'
  if (n < 0) return 't-strong t-negative'
  return 'perfil-points__zero'
}

const POINTS: { label: string; value: number }[] = [
  { label: 'Jugaste', value: AVAILABILITY.jugo },
  { label: 'Quedaste afuera o cediste', value: AVAILABILITY.afuera },
  { label: 'Salir de la espera, si te anotaste el lunes', value: AVAILABILITY.afuera },
  { label: 'Bajarte el mismo día', value: AVAILABILITY.bajaTarde },
  { label: 'Faltar sin avisar', value: AVAILABILITY.noShow },
  { label: 'Bajarte antes, si alguien toma tu lugar', value: 0 },
  { label: 'Salir de la espera, si te anotaste después', value: 0 },
]

export function ReglasPage() {
  return (
    <InfoPage title="Reglas">
      <InfoCard title="Anotarse">
        <Bullets
          items={[
            'Abre el lunes.',
            'El día en que te anotás va primero: lunes antes que martes.',
            'Abonados antes que invitados.',
            'La app ordena sola. Nadie lo toca a mano.',
          ]}
        />
      </InfoCard>

      <InfoCard title="Quién juega">
        <p className="t-subhead">Tu prioridad (cuentan las últimas {AVAILABILITY.ventana} fechas):</p>
        <div className="perfil-points">
          {POINTS.map((p) => (
            <div className="perfil-points__row" key={p.label}>
              <span>{p.label}</span>
              <span className={`num ${pointsClass(p.value)}`}>{signed(p.value)}</span>
            </div>
          ))}
        </div>
        <Bullets
          items={[
            'Al bajarte elegís la razón: "Puedo ir, pero que juegue otro" (cediste) o "No puedo ir".',
            'Si volvés a anotarte por si alguien se baja y después salís, sigue contando lo que habías hecho.',
            'Empate: entra quien quedó afuera más recientemente, después el ranking.',
          ]}
        />
      </InfoCard>

      <InfoCard title="Parejas fijas">
        <Bullets
          items={['Si el mes tiene parejas fijas, entra la pareja completa.', 'Si falta uno, los sueltos completan.']}
        />
      </InfoCard>

      <InfoCard title="La plata">
        <Bullets
          items={[
            'El club cobra por turno (una cancha, una noche). Se pagan por adelantado y quedan en el pozo.',
            'Cada noche jugada en el club gasta un turno: lo pagan, en partes iguales, los que jugaron.',
            'Si llueve o no se juega, el turno no se pierde: lo usa el próximo jueves, aunque sea de otro mes.',
            'Tu saldo es lo que pusiste menos lo que jugaste. Arrastra siempre.',
            'Cuando se pagan turnos nuevos, pone más el que más jugó, hasta quedar todos parejos.',
            'Un invitado paga la noche que juega a quien le cobre; queda anotado quién tiene esa plata.',
            'Un turno que se paga y se pierde lo absorben todos los abonados por igual.',
            'Bajarte nunca cuesta plata.',
          ]}
        />
      </InfoCard>

      <InfoCard title="El ranking" id="ranking">
        <Bullets
          items={[
            'Todos arrancan en 1000 puntos.',
            // guion no separable (U+2011): el resultado no se corta en dos renglones
            'Cada set cuenta: un 6‑0 mueve más que un 7‑6.',
            'Ganarle a mejores suma más. Las sorpresas mueven más.',
            'Rotar parejas hace el ranking más preciso.',
            // la misma palabra que se ve en la tabla y al armar parejas
            'Calibrando: con pocos partidos, los puntos todavía se mueven. Jugar más los afina.',
            `Insignias: ${BADGE_TITLE.racha} (más partidos ganados seguidos, desde ${MIN_RACHA}), ${BADGE_TITLE.presente} (más fechas seguidas jugadas, desde ${MIN_PRESENTE}) y ${BADGE_TITLE.dupla} (la pareja que más gana junta, desde ${MIN_TOGETHER} partidos).`,
            'Las insignias son de hoy: se pierden si se corta la racha o alguien te pasa. Si hay empate, se comparten.',
            'El pronóstico sale de los puntos, con cautela: un partido de pádel tiene mucho azar, así que casi nunca pasa del 70%.',
            'Al armar, la app sugiere el partido más parejo.',
          ]}
        />
      </InfoCard>
    </InfoPage>
  )
}
