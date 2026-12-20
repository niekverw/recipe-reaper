/**
 * Single source for client-side validation rules. Mirrors the backend:
 * usernames (backend/src/utils/usernameGenerator.ts), display names (utils/displayName.ts),
 * email (authService.validateEmail: has an "@", at most 320 chars) and the password minimum.
 */

export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 24
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]*[a-z0-9]$/

export const MIN_PASSWORD_LENGTH = 6
export const MAX_DISPLAY_NAME_LENGTH = 50
export const MAX_EMAIL_LENGTH = 320

/** Lowercase and trim, like the server. */
export const normalizeUsername = (s: string) => s.trim().toLowerCase()
export const normalizeEmail = (s: string) => s.trim().toLowerCase()

/** Returns an error message, or null when the (already normalized) username is well formed. */
export function validateUsernameFormat(username: string): string | null {
  if (!username) return 'Username is required'
  if (username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
    return `Username must be ${USERNAME_MIN_LENGTH} to ${USERNAME_MAX_LENGTH} characters`
  }
  if (!USERNAME_PATTERN.test(username)) {
    return 'Use only lowercase letters, numbers, dots, dashes and underscores, starting and ending with a letter or number'
  }
  return null
}

/** Same rule as the backend: something@something, no whitespace, at most 320 chars. */
export function isValidEmail(email: string): boolean {
  return email.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+$/.test(email)
}

export const INVALID_EMAIL_MESSAGE = 'Please enter a valid email address'

export const passwordTooShortMessage = `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`
