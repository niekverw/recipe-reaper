/**
 * A friend link that a signed-out visitor opened. Kept in sessionStorage across
 * login, sign-up and the Google redirect, then used once after sign-in.
 */
const KEY = 'pendingFriendLink'
const MAX_AGE_MS = 60 * 60 * 1000

export interface PendingFriendLink {
  code: string
  /** Where to go afterwards */
  returnTo: string
}

export function savePendingFriendLink(link: PendingFriendLink) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...link, savedAt: Date.now() }))
  } catch { /* storage unavailable: the visitor can open the link again */ }
}

/** Only paths inside this app; anything that resolves to another origin is rejected. */
function toAppPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/')) return null
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin) return null
    // "/.//host" normalises to "//host", which browsers read as protocol-relative
    if (url.pathname.startsWith('//')) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}

/** Returns the stored link and removes it, so it can only be used once. */
export function takePendingFriendLink(): PendingFriendLink | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    sessionStorage.removeItem(KEY)
    const data = JSON.parse(raw)
    if (typeof data.code !== 'string') return null
    const returnTo = toAppPath(data.returnTo)
    if (!returnTo) return null
    if (Date.now() - Number(data.savedAt) > MAX_AGE_MS) return null
    return { code: data.code, returnTo }
  } catch {
    return null
  }
}

export function hasPendingFriendLink() {
  try { return sessionStorage.getItem(KEY) !== null } catch { return false }
}
