/** Parse an LLM JSON response; falls back to the first {...} block when there is surrounding text. */
export function parseJsonResponse<T = unknown>(text: string): T {
  try {
    return JSON.parse(text) as T
  } catch {
    const match = text.match(/\{[\s\S]*\}/)
    if (match) return JSON.parse(match[0]) as T
    throw new Error('Invalid JSON response from AI model')
  }
}
