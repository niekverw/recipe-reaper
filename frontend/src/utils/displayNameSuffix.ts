/** " (Name)" for next to an @username, or "" when the name is missing, empty or just the username again. */
export function nameSuffix(username: string | undefined, displayName: string | undefined): string {
  const name = displayName?.trim()
  if (!name || name.toLowerCase() === (username ?? '').toLowerCase()) return ''
  return ` (${name})`
}
