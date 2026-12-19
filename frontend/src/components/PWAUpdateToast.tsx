import { useEffect, useState } from 'react'

type Status = 'idle' | 'needRefresh' | 'offlineReady'

const LEGACY_FLAG = 'pwa-legacy-sw-cleanup'
const PRELOAD_FLAG = 'pwa-preload-reload'

/** Unregister service workers that are not our current /sw.js (e.g. from old builds) and reload once. */
async function cleanupLegacyServiceWorkers(): Promise<boolean> {
  if (sessionStorage.getItem(LEGACY_FLAG)) return false
  const regs = await navigator.serviceWorker.getRegistrations()
  const legacy = regs.filter((r) => {
    const url = (r.active ?? r.waiting ?? r.installing)?.scriptURL
    return url && new URL(url).pathname !== '/sw.js'
  })
  if (legacy.length === 0) return false
  sessionStorage.setItem(LEGACY_FLAG, '1')
  await Promise.all(legacy.map((r) => r.unregister()))
  window.location.reload()
  return true
}

const UPDATE_CHECK_MS = 60 * 60 * 1000

function isEditing(): boolean {
  const el = document.activeElement
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)
}

/**
 * Registers the service worker (after page load/idle) and keeps the app up to date.
 * New service workers skipWaiting + clientsClaim, so a deploy takes over by itself; when that
 * happens under an already-controlled page we reload to pick up the new assets. If the user is
 * typing we show a small toast instead of interrupting. Also reloads on stale lazy-chunk errors.
 */
export default function PWAUpdateToast() {
  const [status, setStatus] = useState<Status>('idle')

  useEffect(() => {
    // A deploy removes old hashed chunks; a still-open old page then fails to lazy-load one.
    const onPreloadError = (e: Event) => {
      e.preventDefault()
      if (sessionStorage.getItem(PRELOAD_FLAG) === String(Math.floor(Date.now() / 30000))) return // avoid loops
      sessionStorage.setItem(PRELOAD_FLAG, String(Math.floor(Date.now() / 30000)))
      window.location.reload()
    }
    window.addEventListener('vite:preloadError', onPreloadError)
    return () => window.removeEventListener('vite:preloadError', onPreloadError)
  }, [])

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

    let cancelled = false
    let interval: number | undefined
    const hadController = !!navigator.serviceWorker.controller

    const onControllerChange = () => {
      if (!hadController) return // first install claiming this page: nothing stale to replace
      if (isEditing()) setStatus('needRefresh')
      else window.location.reload()
    }

    const register = async () => {
      try {
        const { registerSW } = await import('virtual:pwa-register')
        if (cancelled) return
        if (await cleanupLegacyServiceWorkers()) return
        navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
        registerSW({
          immediate: false,
          onOfflineReady: () => {
            console.info('[PWA] App ready for offline use.')
            setStatus('offlineReady')
          },
          onRegisteredSW: (_url, registration) => {
            if (!registration) return
            const check = () => void registration.update().catch(() => {})
            interval = window.setInterval(check, UPDATE_CHECK_MS)
            document.addEventListener('visibilitychange', () => {
              if (document.visibilityState === 'visible') check()
            })
          },
          onRegisterError: (error) => console.error('Service worker registration failed:', error)
        })
      } catch (error) {
        console.error('Service worker registration failed:', error)
      }
    }

    const schedule = () => {
      const ric = (window as typeof window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback
      if (typeof ric === 'function') ric(() => void register())
      else window.setTimeout(() => void register(), 1500)
    }

    if (document.readyState === 'complete') schedule()
    else window.addEventListener('load', schedule, { once: true })

    return () => {
      cancelled = true
      window.removeEventListener('load', schedule)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      if (interval) window.clearInterval(interval)
    }
  }, [])

  useEffect(() => {
    if (status !== 'offlineReady') return
    const t = window.setTimeout(() => setStatus('idle'), 4000)
    return () => window.clearTimeout(t)
  }, [status])

  if (status === 'idle') return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
    >
      {status === 'needRefresh' ? (
        <>
          <span>App updated</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700"
          >
            Reload
          </button>
        </>
      ) : (
        <span>App ready for offline use</span>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => setStatus('idle')}
        className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
      >
        ✕
      </button>
    </div>
  )
}
