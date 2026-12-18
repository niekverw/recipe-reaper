const isDev = import.meta.env.DEV

/** Debug/info output is dev-only; warn/error always log. */
export const logger = {
  debug: (...args: unknown[]): void => {
    if (isDev) console.log(...args)
  },
  info: (...args: unknown[]): void => {
    if (isDev) console.info(...args)
  },
  warn: (...args: unknown[]): void => console.warn(...args),
  error: (...args: unknown[]): void => console.error(...args),
}
