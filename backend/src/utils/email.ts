export const MAX_EMAIL_LENGTH = 320

/** Canonical stored form of an email (the user model applies this once, callers pass raw input). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/** Returns an error message, or null if the value is an acceptable email address. */
export function validateEmail(email: unknown): string | null {
  if (typeof email !== 'string') return 'Email is invalid'
  const trimmed = email.trim()
  if (trimmed.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+$/.test(trimmed)) {
    return 'Please enter a valid email address'
  }
  return null
}
