// El logo de Pádel Boedo: un jugador rematando, hecho con pocos trazos
// (cabeza = un punto, cuerpo = una pincelada), con la paleta con sus agujeros
// y la pelota amarilla. Azul de cancha sobre blanco.
// Variantes (512×512):
//   - icon.svg: con esquinas redondeadas (pestaña del navegador, logo en la app)
//   - icon-full.svg: cuadrado lleno (iOS redondea solo; si hay transparencia la pinta de negro)
//   - icon-maskable.svg: dibujo achicado sobre fondo lleno (Android recorta círculos/squircles)
//   - logo-mark.svg: solo el dibujo, sin fondo (pantalla de carga)
//   - splash/*.png: el dibujo sobre blanco (pantalla de inicio de la app instalada en iPhone)
// Uso: node scripts/make-icons.mjs

const defs = `
  <defs>
    <linearGradient id="pb-ink" gradientUnits="userSpaceOnUse" x1="140" y1="80" x2="420" y2="440">
      <stop offset="0" stop-color="#3D8BFF"/>
      <stop offset="1" stop-color="#1A4FC4"/>
    </linearGradient>
    <clipPath id="pb-tile"><rect width="512" height="512" rx="112"/></clipPath>
  </defs>`

const INK = 'url(#pb-ink)'

// la pelota y el jugador (centrados en el lienzo de 512)
const mark = `
  <circle cx="404" cy="94" r="31" fill="#D7F032"/>
  <g transform="translate(256 262) scale(1.1) translate(-278 -258)">
    <g transform="rotate(38 336 148)">
      <path d="M327 194h18v40a9 9 0 0 1 -18 0z" fill="${INK}"/>
      <path d="M322 186L336 206L350 186Z" fill="${INK}"/>
      <ellipse cx="336" cy="148" rx="39" ry="48" fill="${INK}"/>
      <g fill="#ffffff">
        <circle cx="324" cy="131" r="5.2"/><circle cx="342" cy="126" r="5.2"/>
        <circle cx="332" cy="148" r="5.2"/><circle cx="350" cy="144" r="5.2"/>
        <circle cx="322" cy="165" r="5.2"/><circle cx="340" cy="167" r="5.2"/>
      </g>
    </g>
    <circle cx="228" cy="166" r="33" fill="${INK}"/>
    <path d="M238 236C258 222 278 208 296 190L308 200C292 222 270 242 246 256Z" fill="${INK}"/>
    <path d="M252 220C302 262 290 368 150 440C236 368 244 292 214 242C224 228 238 220 252 220Z" fill="${INK}"/>
    <path d="M232 312C276 326 302 360 310 416C290 384 264 360 222 346Z" fill="${INK}"/>
  </g>`

const white = `<rect width="512" height="512" fill="#ffffff"/>`

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}${body}
</svg>
`

export const logoRounded = svg(`
  <g clip-path="url(#pb-tile)">${white}${mark}
  </g>`)

export const logoFull = svg(`${white}${mark}`)

// Android: lo importante tiene que caber en el círculo central (radio 40%)
export const logoMaskable = svg(`${white}
  <g transform="translate(256 256) scale(.74) translate(-262 -256)">${mark}
  </g>`)

export const logoMark = svg(mark)

// Pantalla de inicio de iPhone: el dibujo sobre blanco, centrado
export const logoOnWhite = (w, h) => {
  const size = Math.round(Math.min(w, h) * 0.42)
  const x = Math.round((w - size) / 2)
  const y = Math.round((h - size) / 2 - h * 0.03)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#ffffff"/>
  <svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 512 512">${defs}${mark}
  </svg>
</svg>
`
}
