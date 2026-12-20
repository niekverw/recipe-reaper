/** Longest name a user can set themselves (counted in characters, not bytes). */
export const MAX_DISPLAY_NAME_LENGTH = 50

// Control characters and bidi overrides/isolates (can make text render misleadingly)
const FORBIDDEN = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u

/** Trim and collapse runs of whitespace into one space. */
export function normalizeDisplayName(input: string): string {
  return input.replace(/\s+/g, ' ').trim()
}

/** Returns an error message, or null if the (normalized) name is acceptable. Plain text only. */
export function validateDisplayName(name: unknown): string | null {
  if (typeof name !== 'string') return 'Name is required'
  if (FORBIDDEN.test(name)) return 'Name contains characters that are not allowed'
  const normalized = normalizeDisplayName(name)
  if (!normalized) return 'Name is required'
  if ([...normalized].length > MAX_DISPLAY_NAME_LENGTH) {
    return `Name can be at most ${MAX_DISPLAY_NAME_LENGTH} characters`
  }
  return null
}

/** Like validateDisplayName, but an empty name is fine (it clears the name). */
export function validateOptionalDisplayName(name: unknown): string | null {
  if (typeof name === 'string' && !normalizeDisplayName(name)) return null
  return validateDisplayName(name)
}
