import { CalendarDays, Link2, Trophy, Users, Wallet } from 'lucide-react'
import { AVAILABILITY } from '../lib/priority'
import { Pill } from '../ui'
import { Bullets, InfoCard, InfoPage } from './perfil/InfoPage'

// Las reglas del grupo, públicas: la app las aplica sola. Los números de la
// disponibilidad salen de lib/priority.ts (si cambian allá, cambian acá).

function signed(n: number): string {
  if (n > 0) return `+${n}`
  if (n < 0) return `−${Math.abs(n)}`
  return '0'
}

const POINTS: { label: string; value: number }[] = [
  { label: 'Jugaste', value: AVAILABILITY.jugo },
  { label: 'Quedaste afuera o cediste', value: AVAILABILITY.afuera },
  { label: 'Bajarte el mismo día', value: AVAILABILITY.bajaTarde },
  { label: 'Faltar sin avisar', value: AVAILABILITY.noShow },
  { label: 'Bajarte antes, si alguien toma tu lugar', value: 0 },
]

export function ReglasPage() {
  return (
    <InfoPage title="Reglas">
      <InfoCard icon={CalendarDays} title="Anotarse">
        <Bullets
          items={[
            'Abre el lunes.',
            'El día en que te anotás va primero: lunes antes que martes.',
            'Abonados antes que invitados.',
            'La app ordena sola. Nadie lo toca a mano.',
          ]}
        />
      </InfoCard>

      <InfoCard icon={Users} title="Quién juega">
        <p className="t-subhead">La disponibilidad suma, últimas {AVAILABILITY.ventana} fechas:</p>
        <div className="perfil-points">
          {POINTS.map((p) => (
            <div className="perfil-points__row" key={p.label}>
              <span>{p.label}</span>
              <Pill tone={p.value > 0 ? 'positive' : p.value < 0 ? 'negative' : 'neutral'}>
                <span className="num">{signed(p.value)}</span>
              </Pill>
            </div>
          ))}
        </div>
        <Bullets items={['Empate: entra quien quedó afuera más recientemente, después el ranking.']} />
      </InfoCard>

      <InfoCard icon={Link2} title="Parejas fijas">
        <Bullets
          items={['Si el mes tiene parejas fijas, entra la pareja completa.', 'Si falta uno, los sueltos completan.']}
        />
      </InfoCard>

      <InfoCard icon={Wallet} title="La plata">
        <Bullets
          items={[
            'Pagás lo que jugás.',
            'Cada noche = abono ÷ jueves del mes, dividido entre los que jugaron.',
            'Si llueve y queda turno a favor, se descuenta del mes siguiente.',
            'Bajarte nunca cuesta plata.',
          ]}
        />
      </InfoCard>

      <InfoCard icon={Trophy} title="El ranking" id="ranking">
        <Bullets
          items={[
            'Todos arrancan en 1000 puntos.',
            'Cada set cuenta: un 6-0 mueve más que un 7-6.',
            'Ganarle a mejores suma más. Las sorpresas mueven más.',
            'Rotar parejas hace el ranking más preciso.',
            'Con pocos partidos sos “provisorio”: jugar más también suma.',
            'El pronóstico usa los puntos.',
            'Al armar, la app sugiere el partido más parejo.',
          ]}
        />
        <p className="t-footnote">Modelo openskill, de la familia de TrueSkill.</p>
      </InfoCard>
    </InfoPage>
  )
}
