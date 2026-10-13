import { Bullets, InfoCard, InfoPage } from './perfil/InfoPage'

// Política de privacidad — requisito de Google Play y App Store.
// URL pública: /privacidad (se ve sin sesión).
const CONTACT = 'ian@familycapital.com.ar'

export function PrivacidadPage() {
  return (
    <InfoPage title="Privacidad">
      <InfoCard title="Qué guardamos">
        <Bullets
          items={[
            'Tu nombre y tu email.',
            'Tu foto de perfil, si alguien del grupo la carga.',
            'Inscripciones, resultados, votos y pagos del grupo.',
            'En este dispositivo: tu sesión y tu email, para entrar sin claves.',
          ]}
        />
      </InfoCard>

      <InfoCard title="Dónde y para qué">
        <Bullets
          items={[
            'En Supabase, con acceso solo para los miembros del grupo.',
            // el bucket de fotos es público (schema-v10): no prometer más que eso
            'Salvo las fotos: son públicas, se pueden ver sin entrar a la app.',
            'Solo para organizar el grupo.',
          ]}
        />
      </InfoCard>

      <InfoCard title="Qué no hacemos">
        <Bullets
          items={[
            'Sin publicidad ni rastreo.',
            'No vendemos ni compartimos tus datos.',
            // la foto la elige cada uno desde el teléfono: la app no abre la cámara ni lee contactos
            'No accedemos a tus contactos, ubicación ni cámara.',
          ]}
        />
      </InfoCard>

      <InfoCard title="Tus datos">
        <Bullets
          items={[
            '“Salir de este dispositivo” borra tu sesión y tu email de ahí.',
            // "sacar" la quita del perfil; el archivo (y los de fotos anteriores) sigue guardado
            'Cualquiera del grupo puede cambiar o sacar la foto de un perfil (Perfil › Jugadores).',
            <>
              Para borrar tus datos, fotos anteriores incluidas, pedíselo a Ian:{' '}
              <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
            </>,
          ]}
        />
      </InfoCard>

      <p className="t-footnote t-center">Actualizada en octubre 2026</p>
    </InfoPage>
  )
}
