/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import pkg from './package.json' with { type: 'json' }

// The repository is named workout-app, so on GitHub Pages it runs under /workout-app/.
// Renaming the repository = new address = empty data on the phone (IndexedDB is bound to the address).
const BASE = '/workout-app/'

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? BASE : '/',
  define: { __APP_VERSION__: JSON.stringify(`${pkg.version} (${new Date().toISOString().slice(0, 10)})`) },
  json: { stringify: true }, // the large exercises JSON is loaded via JSON.parse (faster than a JS literal)
  resolve: { alias: { '@data': fileURLToPath(new URL('./data', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt', // autoUpdate could reload the page during an unfinished workout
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
            // exercise images (links to free-exercise-db): shown once = available offline too
            // <img crossOrigin="anonymous">: the response is not opaque, so Workbox CacheFirst stores it
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\/.*\.(jpg|png)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'exercise-images', expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  // the local-day and daylight saving tests need a zone with a DST change (a CI machine runs in UTC)
  test: { environment: 'node', include: ['src/**/*.test.ts'], env: { TZ: 'Europe/Bratislava' } },
}))
