/**
 * Minimal leveled logger (no dependencies).
 *
 * Level comes from LOG_LEVEL (debug|info|warn|error|silent). Default:
 *   - NODE_ENV=test        -> warn
 *   - NODE_ENV=production  -> info
 *   - otherwise            -> debug
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const ORDER: Record<LogLevel | 'silent', number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 }

function resolveThreshold(): number {
  const configured = (process.env.LOG_LEVEL || '').toLowerCase() as LogLevel | 'silent'
  if (configured in ORDER) return ORDER[configured]
  if (process.env.NODE_ENV === 'test') return ORDER.warn
  if (process.env.NODE_ENV === 'production') return ORDER.info
  return ORDER.debug
}

export interface Logger {
  debug(...args: unknown[]): void
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
  child(scope: string): Logger
}

function create(scope?: string): Logger {
  const emit = (level: LogLevel, args: unknown[]) => {
    // Resolve per call so LOG_LEVEL / NODE_ENV changes (e.g. in tests) are honoured
    if (ORDER[level] < resolveThreshold()) return
    const prefix = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)}${scope ? ` [${scope}]` : ''}`
    const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
    fn(prefix, ...args)
  }
  return {
    debug: (...a) => emit('debug', a),
    info: (...a) => emit('info', a),
    warn: (...a) => emit('warn', a),
    error: (...a) => emit('error', a),
    child: (s) => create(scope ? `${scope}:${s}` : s),
  }
}

export const logger: Logger = create()
export default logger
