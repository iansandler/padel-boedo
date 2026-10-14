// Genera el logo (SVG) y los PNG de íconos en public/.
// iOS no soporta SVG en pantalla de inicio; Android prefiere PNG en el manifest.
// Uso: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { logoFull, logoMark, logoMaskable, logoOnWhite, logoRounded } from './logo-art.mjs'

writeFileSync('public/icon.svg', logoRounded)
writeFileSync('public/icon-full.svg', logoFull)
writeFileSync('public/icon-maskable.svg', logoMaskable)
writeFileSync('public/logo-mark.svg', logoMark)
console.log('✓ public/icon.svg, icon-full.svg, icon-maskable.svg, logo-mark.svg')

const jobs = [
  { src: 'public/icon-full.svg', out: 'public/apple-touch-icon.png', size: 180 },
  { src: 'public/icon-full.svg', out: 'public/icon-192.png', size: 192 },
  { src: 'public/icon-full.svg', out: 'public/icon-512.png', size: 512 },
  { src: 'public/icon-maskable.svg', out: 'public/icon-maskable-512.png', size: 512 },
]

for (const { src, out, size } of jobs) {
  await sharp(src, { density: 300 }).resize(size, size).png().toFile(out)
  console.log(`✓ ${out} (${size}x${size})`)
}

// Pantalla de inicio en iPhone (PWA instalada): el logo sobre fondo blanco.
// iOS pide una imagen por tamaño exacto de pantalla (ancho×alto en puntos, densidad).
export const SPLASHES = [
  [440, 956, 3], // 16 Pro Max
  [402, 874, 3], // 16 Pro
  [430, 932, 3], // 14/15 Pro Max, 15/16 Plus
  [393, 852, 3], // 14/15 Pro, 15, 16
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 13, 14
  [375, 812, 3], // X, XS, 11 Pro, mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [375, 667, 2], // 8, SE
]
mkdirSync('public/splash', { recursive: true })
for (const [w, h, dpr] of SPLASHES) {
  const out = `public/splash/${w * dpr}x${h * dpr}.png`
  await sharp(Buffer.from(logoOnWhite(w * dpr, h * dpr))).png({ compressionLevel: 9 }).toFile(out)
  console.log(`✓ ${out}`)
}
