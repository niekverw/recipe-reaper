/** Thrown when every AI model was rate limited. Controllers map it to HTTP 429. */
export class AiRateLimitError extends Error {
  constructor(message = 'Rate limit exceeded for AI service. Please try again in a few moments.') {
    super(message)
    this.name = 'AiRateLimitError'
    Object.setPrototypeOf(this, AiRateLimitError.prototype)
  }
}

/** Thrown when all models failed / timed out (not purely rate limits). Controllers map it to HTTP 503. */
export class AiUnavailableError extends Error {
  constructor(message = 'All AI models are busy right now. Please try again in a minute.') {
    super(message)
    this.name = 'AiUnavailableError'
    Object.setPrototypeOf(this, AiUnavailableError.prototype)
  }
}

/** Thrown when no AI provider is usable (missing/invalid API keys). */
export class AiConfigError extends Error {
  constructor(message = 'AI service configuration error. Please contact support.') {
    super(message)
    this.name = 'AiConfigError'
    Object.setPrototypeOf(this, AiConfigError.prototype)
  }
}

export type AiErrorKind = 'rate_limit' | 'overload' | 'timeout' | 'not_found' | 'auth' | 'other'

const statusOf = (e: any): Array<number | string | undefined> => [e?.status, e?.code, e?.response?.status]

/** Classify a provider failure. rate_limit/overload/timeout/not_found mean "try the next model". */
export function classifyAiError(err: unknown): AiErrorKind {
  if (err instanceof AiRateLimitError) return 'rate_limit'
  const e = err as any
  const message = String(e?.message ?? err ?? '')
  const codes = statusOf(e)
  const has = (...vals: Array<number | string>) => codes.some(c => c !== undefined && vals.includes(c))

  if (has(429, 'RESOURCE_EXHAUSTED') || /quota|rate[ _]limit|RESOURCE_EXHAUSTED|tokens per minute/i.test(message)) return 'rate_limit'
  if (has(503, 'UNAVAILABLE') || /UNAVAILABLE|overloaded|high demand/i.test(message)) return 'overload'
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError' || /aborted|timed out|timeout/i.test(message)) return 'timeout'
  if (has(404, 'NOT_FOUND') || /NOT_FOUND|model .*not found|is not found/i.test(message)) return 'not_found'
  if (has(401, 403, 'UNAUTHENTICATED', 'PERMISSION_DENIED') || /API key|invalid_api_key/i.test(message)) return 'auth'
  return 'other'
}

/** True for quota / rate-limit failures. */
export const isRateLimitError = (err: unknown): boolean => classifyAiError(err) === 'rate_limit'

/**
 * Shared service-level error mapping: turns whatever generate()/parsing threw into the error
 * the controllers expect.
 */
export function toServiceError(action: string, error: unknown): Error {
  if (error instanceof AiRateLimitError || error instanceof AiUnavailableError || error instanceof AiConfigError) {
    return error
  }
  if (error instanceof Error) {
    const kind = classifyAiError(error)
    if (kind === 'rate_limit') return new AiRateLimitError()
    if (kind === 'auth') return new AiConfigError()
    return new Error(`Failed to ${action}: ${error.message}`)
  }
  return new Error(`Failed to ${action}: Unknown error`)
}
