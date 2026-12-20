// Visits are recorded by PWAInstallPrompt once signed in. Captures `beforeinstallprompt` at module load (import early in main.tsx) and
// decides when the install prompt may be shown.

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export const FLAG_KEY = 'rr:first-recipe-saved'
export const DISMISS_KEY = 'rr:pwa-install-dismissed'
export const VISIT_COUNT_KEY = 'rr:visit-count'
export const LAST_VISIT_KEY = 'rr:last-visit'
export const VISIT_GAP_MS = 30 * 60 * 1000
export const MIN_VISITS = 2
export const NOT_NOW_MS = 30 * 24 * 60 * 60 * 1000
export const CLOSE_MS = 180 * 24 * 60 * 60 * 1000
const FORM_ROUTES = [/^\/add-recipe\/?$/, /^\/recipe\/[^/]+\/edit\/?$/, /^\/share-target\/?$/]

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

const safeGet = (k: string): string | null => {
  try { return localStorage.getItem(k) } catch { return null }
}
const safeSet = (k: string, v: string) => {
  try { localStorage.setItem(k, v) } catch { /* ignore */ }
}
const safeRemove = (k: string) => {
  try { localStorage.removeItem(k) } catch { /* ignore */ }
}

export function getDeferredPrompt() {
  return deferred
}
export function clearDeferredPrompt() {
  deferred = null
  notify()
}
export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function markFirstRecipeSaved() {
  if (safeGet(FLAG_KEY) === '1') return
  safeSet(FLAG_KEY, '1')
  notify()
}
export function hasSavedFirstRecipe() {
  return safeGet(FLAG_KEY) === '1'
}

/** Count a visit: the app was loaded more than 30 minutes after the last recorded one. */
export function recordVisit(now = Date.now()) {
  const last = Number(safeGet(LAST_VISIT_KEY))
  const count = parseInt(safeGet(VISIT_COUNT_KEY) ?? '', 10)
  const known = Number.isFinite(last) && last > 0
  if (!known || now - last > VISIT_GAP_MS || now < last) {
    safeSet(VISIT_COUNT_KEY, String((Number.isFinite(count) ? count : 0) + 1))
  }
  safeSet(LAST_VISIT_KEY, String(now))
}
export function getVisitCount() {
  const n = parseInt(safeGet(VISIT_COUNT_KEY) ?? '', 10)
  return Number.isFinite(n) ? n : 0
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true
  const mq = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
  return iosStandalone || mq || safeGet('pwa-installed') === 'true'
}

/** Migrate legacy pwa-install-dismissed* keys into the {until} store. */
export function migrateLegacyDismissal(now = Date.now()) {
  const permanent = safeGet('pwa-install-dismissed')
  const temp = safeGet('pwa-install-dismissed-temporarily')
  const attempted = safeGet('pwa-install-attempted')
  if (permanent === null && temp === null && attempted === null) return
  let until = 0
  if (permanent === 'true') until = now + CLOSE_MS
  const t = temp ? parseInt(temp, 10) : NaN
  if (!Number.isNaN(t)) until = Math.max(until, t)
  const a = attempted ? parseInt(attempted, 10) : NaN
  if (!Number.isNaN(a)) until = Math.max(until, a + NOT_NOW_MS)
  if (until > now && !getDismissedUntil()) safeSet(DISMISS_KEY, JSON.stringify({ until }))
  safeRemove('pwa-install-dismissed')
  safeRemove('pwa-install-dismissed-temporarily')
  safeRemove('pwa-install-attempted')
}

export function getDismissedUntil(): number {
  const raw = safeGet(DISMISS_KEY)
  if (!raw) return 0
  try {
    const until = Number(JSON.parse(raw)?.until)
    return Number.isFinite(until) ? until : 0
  } catch {
    return 0
  }
}
export function isDismissed(now = Date.now()) {
  migrateLegacyDismissal(now)
  return getDismissedUntil() > now
}
export function dismiss(kind: 'notNow' | 'close', now = Date.now()) {
  safeSet(DISMISS_KEY, JSON.stringify({ until: now + (kind === 'notNow' ? NOT_NOW_MS : CLOSE_MS) }))
  notify()
}

export function isFormRoute(pathname: string) {
  return FORM_ROUTES.some((re) => re.test(pathname))
}

/** Signed in, and either saved a recipe or on at least the 2nd visit; not installed, dismissed or on a form. */
export function shouldShowInstallPrompt(pathname: string, signedIn: boolean, now = Date.now()): boolean {
  const engaged = hasSavedFirstRecipe() || getVisitCount() >= MIN_VISITS
  return signedIn && engaged && !isStandalone() && !isDismissed(now) && !isFormRoute(pathname)
}

/** Phones and tablets: touch device or small screen. */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false
  const mq = (q: string) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches
  return mq('(pointer: coarse)') || 'ontouchstart' in window || window.innerWidth < 768
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    safeSet('pwa-installed', 'true')
    deferred = null
    notify()
  })
}
