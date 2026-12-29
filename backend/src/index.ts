import { config } from 'dotenv'
import { join, resolve } from 'path'
import { existsSync } from 'fs'
import type { Server } from 'http'

// Load .env from the root directory (parent of backend)
config({ path: join(__dirname, '../../.env') })

import express, { Request, Response, NextFunction } from 'express'
import cors from 'cors'
import session from 'express-session'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import compression from 'compression'
import { PostgreSQLDatabase, resolveDbName } from './models/database-pg'
import { recipeRoutes } from './routes/recipes'
import { ingredientRoutes } from './routes/ingredients'
import { authRoutes } from './routes/auth'
import { householdRoutes } from './routes/households'
import { userRoutes } from './routes/users'
import { startRetentionJob } from './services/retentionService'
import { friendRoutes } from './routes/friends'
import { commentRoutes } from './routes/comments'
import { shoppingListRoutes } from './routes/shoppingList'
import { errorHandler } from './middleware/errorHandler'
import { ipBlocker } from './middleware/ipBlocker'
import { User } from './types/user'
import passport from './config/passport'
import { logger } from './utils/logger'
import { isServedPath } from './utils/servedPaths'
import { getUploadsDir } from './services/imageService'
import { sessionCookieSecurity } from './utils/sessionCookie'
import { getCategorizer, SUPPORTED_LANGUAGES } from 'ingredient-categorizer'

// Import connect-pg-simple and create session store
const connectPgSimple = require('connect-pg-simple')
const PgStore = connectPgSimple(session)

const app = express()

const NO_CACHE_PATHS = new Set(['/', '/index.html', '/sw.js', '/registerSW.js', '/manifest.webmanifest'])
const PORT = process.env.PORT || 3001

// Trust proxy for accurate IP detection (important for rate limiting and security)
// This tells Express to trust the X-Forwarded-* headers from the specified proxy
// - 'loopback': Trust requests from localhost/loopback interface
// - Set to true to trust all proxies (less secure)
// - Set to IP addresses to trust specific proxies
// - Set to number (e.g., 1) to trust that many hops of proxies
app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal'])

// IP blocking middleware (must be first)
app.use(ipBlocker)

// Middleware
const compressionMiddleware = compression({
  threshold: 1024, // Only compress responses over 1KB
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false
    }

    return compression.filter(req, res)
  }
})
app.use(compressionMiddleware)

const parsePositiveInt = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const isProduction = process.env.NODE_ENV === 'production'
// Normalize ALLOW_PUBLIC_API to a boolean (case-insensitive)
const allowPublicApi = String(process.env.ALLOW_PUBLIC_API || '').toLowerCase() === 'true'

const apiRateLimitWindowMs = parsePositiveInt(process.env.API_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000)
const apiRateLimitMaxRequests = parsePositiveInt(
  process.env.API_RATE_LIMIT_MAX_REQUESTS,
  isProduction ? 2000 : 10000
)

logger.info(`API Rate Limit Config: ${apiRateLimitMaxRequests} requests per ${apiRateLimitWindowMs / 1000 / 60} minutes (${isProduction ? 'production' : 'development'} mode)`)

const notFoundRateLimitWindowMs = parsePositiveInt(
  process.env.NOT_FOUND_RATE_LIMIT_WINDOW_MS,
  15 * 60 * 1000
)
const notFoundRateLimitMax = parsePositiveInt(
  process.env.NOT_FOUND_RATE_LIMIT_MAX,
  isProduction ? 10 : 50
)

// SESSION_MAX_AGE_DAYS: rolling login lifetime, default 465. Some browsers (e.g. Chrome) cap cookies at 400 days.
// The privacy page says "a little over a year": update it if this changes much.
const sessionMaxAgeDays = parsePositiveInt(process.env.SESSION_MAX_AGE_DAYS, 465)
const sessionMaxAgeMs = sessionMaxAgeDays * 24 * 60 * 60 * 1000

// Share target. Installed apps with the old manifest still POST shared content here (the current one uses GET).
// Mounted before CORS and the session on purpose: the OS sends this form with a foreign or "null" Origin, and it
// only redirects to the app page, so it needs no login and changes nothing.
const shareTargetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false })
// Limits are on the encoded length, so the redirect URL stays well below what servers and proxies accept
const SHARE_PARAM_LIMITS = { title: 500, url: 2000, text: 8000 }

const shareTargetLocation = (body: Record<string, unknown>): string => {
  const params = new URLSearchParams()
  for (const [name, limit] of Object.entries(SHARE_PARAM_LIMITS)) {
    const value = body[name]
    if (typeof value !== 'string' || !value) continue
    const chars = Array.from(value.slice(0, limit)) // by code point, never splitting an emoji
    while (new URLSearchParams({ [name]: chars.join('') }).toString().length > limit) {
      chars.length = Math.floor(chars.length * 0.9)
    }
    params.set(name, chars.join(''))
  }
  const query = params.toString()
  return query ? `/share-target?${query}` : '/share-target'
}

app.post('/share-target',
  shareTargetLimiter,
  express.urlencoded({ extended: false, limit: '64kb' }),
  (req: Request, res: Response) => res.redirect(303, shareTargetLocation(req.body ?? {})),
  // Too large or unreadable: still open the app rather than show an error page
  (_err: unknown, _req: Request, res: Response, _next: NextFunction) => res.redirect(303, '/share-target')
)

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps, curl requests, Postman)
    if (!origin) return callback(null, true)

    const allowedOrigins = process.env.NODE_ENV === 'production'
      ? [
          // Parse comma-separated FRONTEND_URL values
          ...(process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',').map(url => url.trim()) : ['https://yourdomain.com']),
          // Also allow localhost origins in production for development
          'http://localhost:5173',
          'http://localhost:5174',
          'http://localhost:5175',
          'http://localhost:3001' // Allow same-origin requests
        ]
      : ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175']

    if (allowedOrigins.includes(origin)) {
      return callback(null, true)
    }

    logger.debug(`CORS blocked origin: ${origin}`)
    return callback(new Error('Not allowed by CORS'))
  },
  credentials: true
}))

// Rate limiting for 404 responses (prevents abuse from unauthorized requests)
const notFoundLimiter = rateLimit({
  windowMs: notFoundRateLimitWindowMs,
  max: notFoundRateLimitMax,
  message: 'Too many invalid requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
})

// Middleware to apply rate limiting only for unauthorized requests
const conditionalNotFoundLimiter = (req: any, res: any, next: any) => {
  // Define allowed paths (same as in the route handler below)
  const allowedPaths = [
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
    '/settings',
    '/privacy',
    '/social',            // Social page (+ /social/friends/:id)
    '/social/',
    '/f/',                // Friend links /f/:code

    // Static assets and PWA files
    '/assets/',           // Bundled JS/CSS files
    '/manifest.webmanifest',
    '/sw.js',
    '/registerSW.js',
    '/workbox-',          // Workbox files (starts with)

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
    '/_redirects'
  ]

  // Check if path is allowed
  const isAllowed = allowedPaths.some(allowedPath => {
    if (allowedPath.endsWith('/')) {
      // For directory-like paths, allow startsWith (e.g., /recipe/ matches /recipe/123)
      return req.path.startsWith(allowedPath)
    }
    // For specific files, require exact match to prevent path traversal
    return req.path === allowedPath
  })

  // Only apply rate limiting for unauthorized requests
  if (!isAllowed) {
    return notFoundLimiter(req, res, next)
  }

  // For allowed requests, continue normally
  next()
}

app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Session configuration
const sessionStore = new PgStore({
    conString: `postgresql://${process.env.DB_USER || 'recipeapp_user'}:${process.env.DB_PASSWORD || 'recipeapp123'}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '5432'}/${resolveDbName()}`,
    tableName: 'session',
    createTableIfMissing: true,
    ttl: sessionMaxAgeDays * 24 * 60 * 60
})

app.use(session({
  store: sessionStore,
  secret: process.env.SESSION_SECRET || 'your-secret-key-change-this-in-production',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    ...sessionCookieSecurity(), // secure in production (assumes HTTPS) unless COOKIE_SECURE says otherwise
    httpOnly: true,
    maxAge: sessionMaxAgeMs
  }
}))

// express-session renews a session with the lifetime stored in it, so sessions from before the limit was lowered
// would keep their old, longer lifetime forever: cap them here.
app.use((req, _res, next) => {
  const cookie = req.session?.cookie
  if (cookie && (cookie.originalMaxAge ?? 0) > sessionMaxAgeMs) {
    cookie.originalMaxAge = sessionMaxAgeMs
    cookie.maxAge = sessionMaxAgeMs
  }
  next()
})

// Passport middleware
app.use(passport.initialize())
app.use(passport.session())

const requireSignedInForApi = (req: Request, res: Response, next: NextFunction) => {
  // Test environment: no authorization required (see CLAUDE.md), matching route-level conditionalAuth
  if (process.env.NODE_ENV === 'test') {
    return next()
  }

  if (req.path.startsWith('/auth')) {
    return next()
  }

  // Allow unauthenticated access to public recipe endpoints when enabled
  if (allowPublicApi && req.method === 'GET' && req.path.startsWith('/recipes')) {
    return next()
  }

  // Shared friend links must open for visitors who aren't signed in yet
  if (req.method === 'GET' && /^\/friends\/link\/[^/]+$/.test(req.path)) {
    return next()
  }

  // The signup form checks/suggests usernames before an account exists (see routes/users.ts)
  if (req.method === 'GET' && /^\/users\/username-(available|suggestion)$/.test(req.path)) {
    return next()
  }

  const isAuthenticated = typeof req.isAuthenticated === 'function'
    ? req.isAuthenticated()
    : Boolean(req.user)

  if (isAuthenticated) {
    return next()
  }

  return res.status(401).json({
    error: {
      message: 'Authentication required. Please sign in and try again.'
    }
  })
}

const apiRateLimiter = rateLimit({
  windowMs: apiRateLimitWindowMs,
  max: apiRateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const user = req.user as User | undefined
    if (user) {
      const key = `user:${user.id}`
      logger.debug(`Rate limit key for ${req.method} ${req.path}: ${key} (${user.displayName})`)
      return key
    }
    // For non-authenticated requests, use IP as fallback
    const rawIp = req.ip || req.socket.remoteAddress
    const generatedIpKey = rawIp ? ipKeyGenerator(rawIp) : 'unknown'
    logger.debug(`Rate limit key for ${req.method} ${req.path}: ip:${generatedIpKey}`)
    return `ip:${generatedIpKey}`
  },
  skip: (req) => req.path === '/health' || req.path.startsWith('/auth'),
  message: 'Too many requests. Please slow down and try again later.',
  handler: (req, res) => {
    const user = req.user as User | undefined
    const identifier = user?.id
    const displayName = user?.displayName
    logger.warn(`Rate limit hit for ${identifier ? `user:${identifier}` : 'anonymous client'} on ${req.method} ${req.path}`)
    logger.debug(`Rate limit hit details: ${identifier ? `user:${identifier}${displayName ? ` (${displayName})` : ''}` : req.ip}`)
    res.status(429).json({
      error: {
        message: 'Too many requests. Please slow down and try again later.'
      }
    })
  }
})

// Serve uploaded images statically
// Filenames are random UUIDs and never rewritten, so a URL's content never changes
app.use('/uploads', express.static(getUploadsDir(), {
  // private: browsers may cache, shared caches (Cloudflare) must not store possibly-private recipe images
  setHeaders: (res) => res.setHeader('Cache-Control', 'private, max-age=2592000')
}))

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})


// Routes
app.use('/api/auth', authRoutes)
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store')
  next()
})
app.use('/api', requireSignedInForApi)
app.use('/api', apiRateLimiter)
app.use('/api/recipes', recipeRoutes)
app.use('/api/ingredients', ingredientRoutes)
app.use('/api/households', householdRoutes)
app.use('/api/users', userRoutes)
app.use('/api/friends', friendRoutes)
app.use('/api/comments', commentRoutes)
app.use('/api/shopping-list', shoppingListRoutes)

// Only serve public API routes if explicitly enabled
if (allowPublicApi) {
  logger.info('Public API access enabled')
} else {
  logger.info('Public API access restricted - authentication required for most endpoints')
}

// Error handling
app.use(errorHandler)

// Serve React app ONLY for legitimate app routes (whitelist approach)
// Apply security whitelist in all environments for better security
if (true) { // Always apply whitelist - was: process.env.NODE_ENV === 'production'
  app.get(/^\/(?!api|uploads).*/, conditionalNotFoundLimiter, (req, res) => {
    // Only allow legitimate React app routes and static assets
    if (!isServedPath(req.path)) {
      logger.debug('Blocked unauthorized path:', req.path)
      return res.status(404).send('Not Found')
    }

    // Check if this is a request for an actual file
    const distPath = join(process.cwd(), '../frontend/dist')
    const filePath = join(distPath, req.path)
    
    // For security, ensure the resolved path is still within the dist directory
    const resolvedPath = resolve(filePath)
    const distResolved = resolve(distPath)
    
    if (resolvedPath.startsWith(distResolved) && existsSync(filePath)) {
      // Serve the actual file
      logger.debug('Serving static file:', req.path)
      // The service worker script, its registration helper and the manifest must
      // always be revalidated or clients can get stuck on a stale SW.
      if (NO_CACHE_PATHS.has(req.path)) res.setHeader('Cache-Control', 'no-cache')
      else if (req.path.startsWith('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      return res.sendFile(filePath)
    }

    // SPA routes: index.html must always be revalidated so new bundles are picked up
    logger.debug('Serving React app for path:', req.path)
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(join(distPath, 'index.html'))
  })

  // Catch any API routes that weren't handled
  app.get(/^\/api\/.*/, (req, res) => {
    logger.debug('Unhandled API path:', req.path)
    res.status(404).json({ error: 'API route not found' })
  })
}

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' })
})

let server: Server | undefined

// Initialize database and start server
async function startServer() {
  try {
    if (process.env.NODE_ENV === 'test' && !resolveDbName().endsWith('_test')) {
      throw new Error('Refusing to start with NODE_ENV=test against a non-test database')
    }
    await PostgreSQLDatabase.getInstance().initialize()
    startRetentionJob()

    server = app.listen(PORT, () => {
      logger.info(`Server running on port ${PORT}`)
      logger.info(`Health check available at http://localhost:${PORT}/health`)
      // Build the lazily-initialised categorizers after listening so the first shopping-list request is fast.
      setImmediate(() => {
        for (const language of SUPPORTED_LANGUAGES) getCategorizer(language).categorizeIngredient('warmup')
      })
    })
  } catch (error) {
    logger.error('Failed to start server:', error)
    process.exit(1)
  }
}

// Graceful shutdown: systemd stops the service with SIGTERM, Ctrl+C sends SIGINT.
// Finish running requests first, but never hang longer than the timeout.
const SHUTDOWN_TIMEOUT_MS = 10_000
let shuttingDown = false

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  logger.info(`${signal} received, shutting down server...`)
  setTimeout(() => {
    logger.warn('Shutdown timed out, exiting now')
    process.exit(0)
  }, SHUTDOWN_TIMEOUT_MS).unref()

  try {
    if (server) await new Promise<void>(done => server!.close(() => done()))
    await PostgreSQLDatabase.getInstance().close()
  } catch (error) {
    logger.error('Error during shutdown:', error)
  }
  process.exit(0)
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))

if (require.main === module) {
  startServer()
}

export { app, sessionStore }