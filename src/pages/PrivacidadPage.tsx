import { Database, EyeOff, ShieldCheck, UsersRound } from 'lucide-react'
import { Bullets, InfoCard, InfoPage } from './perfil/InfoPage'

// Política de privacidad — requisito de Google Play y App Store.
// URL pública: /privacidad (se ve sin sesión).
const CONTACT = 'ian@familycapital.com.ar'

export function PrivacidadPage() {
  return (
    <InfoPage title="Privacidad">
      <InfoCard icon={Database} title="Qué guardamos">
        <Bullets
          items={[
            'Tu nombre y tu email.',
            'Inscripciones, resultados, votos y pagos del grupo.',
            'En este dispositivo: tu sesión y tu email, para entrar sin claves.',
          ]}
        />
      </InfoCard>

      <InfoCard icon={UsersRound} title="Dónde y para qué">
        <Bullets
          items={[
            'En Supabase, con acceso solo para los miembros del grupo.',
            'Solo para organizar el grupo.',
          ]}
        />
      </InfoCard>

      <InfoCard icon={EyeOff} title="Qué no hacemos">
        <Bullets
          items={[
            'Sin publicidad ni rastreo.',
            'No vendemos ni compartimos tus datos.',
            'No usamos tus contactos, ubicación ni cámara.',
          ]}
        />
      </InfoCard>

      <InfoCard icon={ShieldCheck} title="Tus datos">
        <Bullets
          items={[
            '“Salir de este dispositivo” borra tu sesión y tu email de ahí.',
            <>
              Para borrar tus datos, pedíselo a Ian: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
            </>,
          ]}
        />
      </InfoCard>

      <p className="t-footnote t-center">Actualizada en octubre 2026</p>
    </InfoPage>
  )
}
