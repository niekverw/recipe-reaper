import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import type { Plugin } from 'vite'

/** Preload the self-hosted latin woff2 files (hashed names are only known after bundling). */
function fontPreload(): Plugin {
  return {
    name: 'font-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const fonts = Object.keys(ctx.bundle ?? {}).filter((f) => /(geist|fraunces)-latin-wght-normal-.*\.woff2$/.test(f))
        return fonts.map((f) => ({
          tag: 'link',
          attrs: { rel: 'preload', href: `/${f}`, as: 'font', type: 'font/woff2', crossorigin: '' },
          injectTo: 'head' as const,
        }))
      },
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    fontPreload(),
    VitePWA({
      registerType: 'autoUpdate', // new SW skips waiting + claims clients; page reloads itself (see PWAUpdateToast)
      devOptions: { enabled: false },
      injectRegister: null,
      // Icons are precached by workbox.globPatterns below; listing them here too would duplicate the entries
      includeManifestIcons: false,
      manifest: {
        name: 'Recipe Reaper',
        short_name: 'Recipe Reaper',
        description: 'Your personal recipe reaper with cooking tips and variations',
        theme_color: '#1a1a1a',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/', 
        start_url: '/',
        id: 'recipe-reaper',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icon-maskable-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          },
        ],
        shortcuts: [
          {
            name: 'Add Recipe',
            short_name: 'Add Recipe',
            description: 'Quickly add a new recipe',
            url: '/add-recipe',
            icons: [
              {
                src: 'icon-192.png',
                sizes: '192x192',
                type: 'image/png'
              }
            ]
          }
        ],
        share_target: {
          action: '/share-target',
          method: 'GET', // served by the precached app shell, so sharing also works offline
          params: {
            title: 'title',
            url: 'url',
            text: 'text'
          }
        }
      },
      workbox: {
        // One self-contained sw.js: a separate library file that fails to load leaves a worker that caches nothing
        inlineWorkboxRuntime: true,
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        // The backend must serve every precached file (backend/src/utils/servedPaths.ts), or the install fails
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,jpeg,webp,woff2}'],
        globIgnores: ['icon-black.svg', 'icon-white.svg'], // not used by the app
        // Only recipe images are cached at runtime. /api is never cached (offline data lives in IndexedDB).
        // Upload filenames are UUIDs, so a URL's content never changes -> CacheFirst is safe.
        runtimeCaching: [
          {
            urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith('/uploads/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'recipe-images',
              // about 80 saved recipes (50 household + 30 opened) with up to 4 images each, plus room
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] }
            }
          }
        ],
        // API and uploads are never precached or served via the SPA fallback
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//]
      }
    })
  ],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    globals: true,
    exclude: ['node_modules/**', 'dist/**', 'dist-e2e/**', 'e2e/**']
  },
  server: {
    host: '0.0.0.0', // Bind to all network interfaces for phone access
    port: 5173,      // Default Vite port
    allowedHosts: [
      '.ngrok.io',
      '.ngrok-free.app',
      'localhost',
      '127.0.0.1'
    ],
    proxy: {
      // Proxy API requests to the backend running on localhost
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
      },
      // Proxy uploads requests to the backend for serving images
      '/uploads': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  preview: {
    host: '0.0.0.0', // Bind to all network interfaces for phone access
    port: 5173,      // Same port as development server
    allowedHosts: [
      '.ngrok.io',
      '.ngrok-free.app',
      'localhost',
      '127.0.0.1'
    ],
  },
})