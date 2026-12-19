import { GoogleGenAI } from '@google/genai'
import { logger } from '../utils/logger'

export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite'

let client: GoogleGenAI | null = null

/** Lazily creates the shared Gemini client; logs the model once on first use. */
export function getGeminiClient(): GoogleGenAI {
  if (!client) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable is required')
    }
    client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    logger.info(`Gemini client initialised with model: ${GEMINI_MODEL}`)
  }
  return client
}

/** Thrown by AI services when the provider reports a rate limit / quota failure. Controllers map it to HTTP 429. */
export class AiRateLimitError extends Error {
  constructor(message = 'Rate limit exceeded for AI service. Please try again in a few moments.') {
    super(message)
    this.name = 'AiRateLimitError'
    Object.setPrototypeOf(this, AiRateLimitError.prototype)
  }
}

/** True for quota / rate-limit failures (the new SDK throws ApiError with .status; message is the JSON body). */
export function isRateLimitError(error: Error): boolean {
  const e = error as { status?: number | string; code?: number | string }
  return (
    e.status === 429 ||
    e.status === 'RESOURCE_EXHAUSTED' ||
    e.code === 429 ||
    e.code === 'RESOURCE_EXHAUSTED' ||
    /quota|rate limit/i.test(error.message) ||
    error.message.includes('RESOURCE_EXHAUSTED')
  )
}

export function resetGeminiClientForTests(): void {
  client = null
}
