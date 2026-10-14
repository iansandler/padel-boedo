// El logo de Pádel Boedo: jugador rematando en una cancha azul.
// Una sola ilustración (512×512) y sus variantes:
//   - icon.svg: con esquinas redondeadas (favicon, logo dentro de la app)
//   - icon-full.svg: cuadrado lleno (iOS redondea solo; si hay transparencia la pinta de negro)
//   - icon-maskable.svg: dibujo al 72% sobre fondo lleno (Android recorta círculos/squircles)
//   - splash/*.png: el logo sobre blanco (pantalla de inicio de la app instalada en iPhone)
// Uso: node scripts/make-icons.mjs (escribe los SVG y los PNG en public/)

const defs = `
  <defs>
    <linearGradient id="pb-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4C97FF"/>
      <stop offset="1" stop-color="#2163DD"/>
    </linearGradient>
    <linearGradient id="pb-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1F5FD6"/>
      <stop offset="1" stop-color="#1747B0"/>
    </linearGradient>
    <radialGradient id="pb-ball" cx=".35" cy=".35" r=".75">
      <stop offset="0" stop-color="#F4FF7A"/>
      <stop offset="1" stop-color="#D6EC2C"/>
    </radialGradient>
    <clipPath id="pb-tile"><rect width="512" height="512" rx="112"/></clipPath>
  </defs>`

// fondo: vidrios + piso con líneas
const court = `
    <rect width="512" height="512" fill="url(#pb-sky)"/>
    <g stroke="#ffffff" stroke-opacity=".16" stroke-width="5">
      <path d="M86 0V362M200 0V362M314 0V362M428 0V362"/>
    </g>
    <path d="M0 362H512V512H0Z" fill="url(#pb-floor)"/>
    <path d="M0 362H512" stroke="#ffffff" stroke-opacity=".3" stroke-width="5"/>
    <path d="M40 452H472M256 452V512" stroke="#ffffff" stroke-width="9" stroke-linecap="round"/>`

// el jugador, la paleta y la pelota
const player = `
    <ellipse cx="226" cy="462" rx="70" ry="12" fill="#0A2A73" opacity=".45"/>
    <path d="M250 118C262 58 318 22 380 30" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="14" stroke-linecap="round"/>
    <g stroke="#EAF95A" stroke-linecap="round" opacity=".6">
      <path d="M476 52L506 40" stroke-width="9"/>
      <path d="M482 80L508 74" stroke-width="7"/>
    </g>
    <circle cx="436" cy="74" r="28" fill="url(#pb-ball)"/>
    <path d="M412 60c12 12 36 14 50 2" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>
    <path d="M414 92c12 -8 34 -8 46 4" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>

    <path d="M232 300L270 338L252 384" fill="none" stroke="#E8B38B" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="rotate(-28 250 396)">
      <path d="M226 396c0 -12 10 -18 24 -18c14 0 26 6 26 18z" fill="#ffffff"/>
      <rect x="224" y="394" width="54" height="8" rx="4" fill="#C9D3E3"/>
      <path d="M240 386l14 0" stroke="#FF6A3D" stroke-width="4" stroke-linecap="round"/>
    </g>
    <path d="M206 302L176 350L196 396" fill="none" stroke="#F4C7A3" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="rotate(6 204 406)">
      <path d="M176 408c0 -14 12 -20 28 -20c16 0 30 8 30 20z" fill="#ffffff"/>
      <rect x="174" y="406" width="62" height="9" rx="4.5" fill="#C9D3E3"/>
      <path d="M192 398l16 0" stroke="#FF6A3D" stroke-width="4" stroke-linecap="round"/>
    </g>

    <path d="M188 280h80l8 50h-50l-6 -16l-8 16h-40z" fill="#12305C"/>

    <path d="M206 222L166 214L136 188" fill="none" stroke="#F4C7A3" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="132" cy="184" r="15" fill="#F4C7A3"/>

    <path d="M194 214c10 -12 58 -14 74 -2c10 28 10 62 2 84h-84c-8 -26 -4 -56 8 -82z" fill="#FF6A3D"/>
    <path d="M250 212c10 2 16 6 18 10c10 28 10 52 2 74h-24c10 -26 10 -58 4 -84z" fill="#E4532B"/>
    <circle cx="202" cy="224" r="17" fill="#FF6A3D"/>
    <circle cx="260" cy="222" r="17" fill="#E4532B"/>
    <path d="M214 214c10 8 26 8 36 0" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>

    <path d="M262 222L300 184L314 128" fill="none" stroke="#E8B38B" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="rotate(32 340 76)">
      <rect x="331" y="112" width="18" height="46" rx="8" fill="#12305C"/>
      <rect x="331" y="112" width="18" height="10" rx="4" fill="#EAF95A"/>
      <ellipse cx="340" cy="72" rx="37" ry="44" fill="#1B1F24"/>
      <ellipse cx="340" cy="72" rx="37" ry="44" fill="none" stroke="#EAF95A" stroke-width="8"/>
      <g fill="#4C97FF">
        <circle cx="326" cy="56" r="4.5"/><circle cx="342" cy="50" r="4.5"/><circle cx="356" cy="62" r="4.5"/>
        <circle cx="334" cy="72" r="4.5"/><circle cx="350" cy="78" r="4.5"/><circle cx="322" cy="84" r="4.5"/>
        <circle cx="338" cy="92" r="4.5"/><circle cx="354" cy="96" r="4.5"/>
      </g>
    </g>
    <circle cx="316" cy="126" r="14" fill="#E8B38B"/>

    <circle cx="236" cy="164" r="37" fill="#F4C7A3"/>
    <path d="M200 156c-2 -28 20 -44 42 -42c24 2 38 20 34 40c-12 -8 -28 -12 -44 -10c-12 2 -22 6 -32 12z" fill="#3A2A20"/>
    <path d="M201 152c22 -12 52 -14 75 -2" fill="none" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
    <path d="M262 147l14 -10" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="252" cy="164" rx="4.5" ry="5.5" fill="#1B1F24"/>
    <path d="M246 184c6 4 13 3 17 -2" fill="none" stroke="#1B1F24" stroke-width="4" stroke-linecap="round"/>
    <circle cx="232" cy="180" r="6" fill="#FF8F7A" opacity=".5"/>`

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}${body}
</svg>
`

export const logoRounded = svg(`
  <g clip-path="url(#pb-tile)">${court}${player}
  </g>`)

export const logoFull = svg(`${court}${player}`)

// Android: lo importante tiene que caber en el círculo central (radio 40%)
export const logoMaskable = svg(`${court}
  <g transform="translate(64 80) scale(.72)">${player}
  </g>`)

// Solo el dibujo sobre fondo blanco (pantalla de inicio de iPhone)
export const logoOnWhite = (w, h) => {
  const size = Math.round(Math.min(w, h) * 0.34)
  const x = Math.round((w - size) / 2)
  const y = Math.round((h - size) / 2 - h * 0.04)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#ffffff"/>
  <svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 512 512">${defs}
  <g clip-path="url(#pb-tile)">${court}${player}
  </g></svg>
</svg>
`
}
