// Genera los PNG de íconos desde public/icon.svg (iOS no soporta SVG en
// pantalla de inicio; Android prefiere PNG en el manifest).
// Uso: node scripts/make-icons.mjs
import sharp from 'sharp'

const jobs = [
  { src: 'public/icon.svg', out: 'public/apple-touch-icon.png', size: 180 },
  { src: 'public/icon.svg', out: 'public/icon-192.png', size: 192 },
  { src: 'public/icon.svg', out: 'public/icon-512.png', size: 512 },
  { src: 'public/icon-maskable.svg', out: 'public/icon-maskable-512.png', size: 512 },
]

for (const { src, out, size } of jobs) {
  await sharp(src, { density: 300 }).resize(size, size).png().toFile(out)
  console.log(`✓ ${out} (${size}x${size})`)
}
