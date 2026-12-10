/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import pkg from './package.json' with { type: 'json' }

// Repozitár sa volá workout-app, takže na GitHub Pages beží pod /workout-app/.
// Zmena názvu repozitára = zmena adresy = prázdne dáta v telefóne (IndexedDB je viazaná na adresu).
const BASE = '/workout-app/'

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? BASE : '/',
  define: { __APP_VERSION__: JSON.stringify(`${pkg.version} (${new Date().toISOString().slice(0, 10)})`) },
  json: { stringify: true }, // veľký JSON cvikov sa načíta cez JSON.parse (rýchlejšie ako JS literál)
  resolve: { alias: { '@data': fileURLToPath(new URL('./data', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt', // autoUpdate by mohol obnoviť stránku počas rozpísaného tréningu
      manifest: {
        id: BASE,
        name: 'Workout App',
        short_name: 'Workout',
        description: 'Osobná aplikácia na posilňovanie a stravu',
        lang: 'sk',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0f172a',
        theme_color: '#0f172a',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // obrázky cvikov (odkazy na free-exercise-db): zobrazené raz = dostupné aj offline
            // <img crossOrigin="anonymous">: odpoveď nie je nepriehľadná, takže ju Workbox CacheFirst uloží
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\/.*\.(jpg|png)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'exercise-images', expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}))
