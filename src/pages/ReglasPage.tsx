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
  { label: 'Bajarte el mismo día', value: AVAILABILITY.bajaTarde },
  { label: 'Faltar sin avisar', value: AVAILABILITY.noShow },
  { label: 'Bajarte antes, si alguien toma tu lugar', value: 0 },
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
        <Bullets items={['Empate: entra quien quedó afuera más recientemente, después el ranking.']} />
      </InfoCard>

      <InfoCard title="Parejas fijas">
        <Bullets
          items={['Si el mes tiene parejas fijas, entra la pareja completa.', 'Si falta uno, los sueltos completan.']}
        />
      </InfoCard>

      <InfoCard title="La plata">
        <Bullets
          items={[
            'A principio de mes cada abonado pone su parte: precio del mes ÷ abonados.',
            'Cada noche se reparte entre los que jugaron.',
            'Si jugaste más de lo que pusiste, la diferencia se suma al mes siguiente; si jugaste menos, te queda a favor.',
            'Si llueve y el club no cobra el turno, se descuenta el mes siguiente.',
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
            'Con pocos partidos, tus puntos todavía se acomodan: jugar más los afina.',
            'El pronóstico usa los puntos.',
            'Al armar, la app sugiere el partido más parejo.',
          ]}
        />
      </InfoCard>
    </InfoPage>
  )
}
