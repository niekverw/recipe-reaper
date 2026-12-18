import { GoogleGenAI } from '@google/genai'

export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite'

let client: GoogleGenAI | null = null

/** Lazily creates the shared Gemini client; logs the model once on first use. */
export function getGeminiClient(): GoogleGenAI {
  if (!client) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable is required')
    }
    client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    console.log(`Gemini client initialised with model: ${GEMINI_MODEL}`)
  }
  return client
}

/** True for quota / rate-limit failures (the new SDK throws ApiError with .status; message is the JSON body). */
export function isRateLimitError(error: Error): boolean {
  const status = (error as { status?: number }).status
  return (
    status === 429 ||
    error.message.includes('429') ||
    error.message.includes('quota') ||
    error.message.includes('rate limit') ||
    error.message.includes('RESOURCE_EXHAUSTED')
  )
}

export function resetGeminiClientForTests(): void {
  client = null
}
