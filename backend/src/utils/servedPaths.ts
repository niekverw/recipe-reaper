/**
 * What the server hands out besides /api and /uploads; everything else is a 404.
 * Every file the service worker precaches (globPatterns in frontend/vite.config.ts) must be allowed here:
 * a single 404 makes its install fail, and then nothing works offline.
 */
const SERVED_PATHS = [
  // React app routes
  '/',
  '/login',
  '/forgot-password',
  '/reset-password',
  '/dashboard',
  '/auth/callback',
  '/share-target',
  '/recipe/',           // Covers /recipe/:id and /recipe/:id/edit
  '/add-recipe',
  '/shopping-list',
  '/settings',
  '/privacy',
  '/social',            // Social page
  '/social/',           // /social/friends/:id
  '/f/',                // Friend links /f/:code

  // Static assets and PWA files
  '/assets/',           // Bundled JS/CSS files
  '/manifest.webmanifest',
  '/index.html',        // Precached by the service worker
  '/sw.js',
  '/registerSW.js',

  // Icons and favicons
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/icon.svg',

  // Netlify config files
  '/_headers',
  '/_redirects',

  // Extension downloads and other static bundles
  '/extensions/',
  '/about'
]

/** The service worker imports its library from a file with a hash in the name */
const WORKBOX_FILE = /^\/workbox-[\w-]+\.js$/

/** Entries ending in "/" match everything below them ("/" itself only the root); others match exactly. */
export function isServedPath(path: string): boolean {
  return WORKBOX_FILE.test(path) || SERVED_PATHS.some(served =>
    served !== '/' && served.endsWith('/') ? path.startsWith(served) : path === served)
}
