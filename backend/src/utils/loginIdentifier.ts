const MAX_IDENTIFIER_LENGTH = 320

/**
 * The login identifier (username or email) from a request body: `identifier`, or the
 * legacy `email` field when `identifier` is missing or blank. Trimmed; '' when absent.
 * Used by both the login rate limiter and the login handler so they target the same account.
 */
export function loginIdentifier(body: unknown): string {
  const b = (body ?? {}) as { identifier?: unknown; email?: unknown }
  for (const raw of [b.identifier, b.email]) {
    if (typeof raw === 'string' && raw.trim()) return raw.trim().slice(0, MAX_IDENTIFIER_LENGTH)
  }
  return ''
}

/** Usernames can't contain '@', so it tells the two kinds of identifier apart. */
export function isEmailIdentifier(identifier: string): boolean {
  return identifier.includes('@')
}
