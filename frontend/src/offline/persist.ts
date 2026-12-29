const ASKED_KEY = 'rr-persist-asked'

/** Ask the browser not to evict the offline data. Once per device; a refusal is fine. */
export function requestPersistentStorage(): void {
  try {
    if (!navigator.storage?.persist || localStorage.getItem(ASKED_KEY)) return
    localStorage.setItem(ASKED_KEY, '1')
    void navigator.storage.persist().catch(() => undefined)
  } catch { /* storage unavailable */ }
}

export const isStandalone = () =>
  (window.matchMedia?.('(display-mode: standalone)').matches ?? false) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true
