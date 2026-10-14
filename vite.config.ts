import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // la app avisa "Nueva versión · Actualizar" en vez de cambiar sola en
      // medio de una carga (ver components/UpdatePill.tsx)
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'logo-mark.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Pádel Boedo',
        short_name: 'Pádel Boedo',
        description: 'El abono del jueves, organizado: cupos, parejas, plata y ranking',
        lang: 'es',
        theme_color: '#f2f2f4',
        background_color: '#ffffff', // pantalla de inicio en Android: el logo sobre blanco
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
