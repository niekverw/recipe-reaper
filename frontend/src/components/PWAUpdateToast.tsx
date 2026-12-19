import { useEffect, useRef, useState } from 'react'

type Status = 'idle' | 'needRefresh' | 'updating' | 'offlineReady'

const LEGACY_FLAG = 'pwa-legacy-sw-cleanup'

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

/**
 * Registers the service worker after page load/idle and shows a small toast
 * when a new version is waiting. The page only reloads on explicit user click.
 */
export default function PWAUpdateToast() {
  const [status, setStatus] = useState<Status>('idle')
  const updateRef = useRef<((reload?: boolean) => Promise<void>) | null>(null)
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)

  // registerSW only reloads on `controlling` events flagged isUpdate, which never
  // happens for pages that were not yet controlled by the SW. Drive the reload ourselves.
  const applyUpdate = () => {
    setStatus('updating')
    let done = false
    const reload = () => {
      if (done) return
      done = true
      window.location.reload()
    }
    const waiting = registrationRef.current?.waiting
    navigator.serviceWorker.addEventListener('controllerchange', reload)
    waiting?.addEventListener('statechange', () => {
      if (waiting.state === 'activated') reload()
    })
    void updateRef.current?.(true)
    window.setTimeout(() => {
      registrationRef.current?.waiting?.postMessage({ type: 'SKIP_WAITING' })
      // Give the SW a moment to activate, then reload regardless.
      window.setTimeout(reload, 1000)
    }, 3000)
  }

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

    let cancelled = false
    const register = async () => {
      try {
        const { registerSW } = await import('virtual:pwa-register')
        if (cancelled) return
        if (await cleanupLegacyServiceWorkers()) return
        updateRef.current = registerSW({
          immediate: false,
          onNeedRefresh: () => setStatus('needRefresh'),
          onOfflineReady: () => {
            console.info('[PWA] App ready for offline use.')
            setStatus('offlineReady')
          },
          onRegisteredSW: (_url, registration) => {
            registrationRef.current = registration ?? null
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
          <span>New version available</span>
          <button
            type="button"
            onClick={() => applyUpdate()}
            className="rounded-md bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700"
          >
            Reload
          </button>
        </>
      ) : status === 'updating' ? (
        <span>Updating…</span>
      ) : (
        <span>App ready for offline use</span>
      )}
      {status !== 'updating' && <button
        type="button"
        aria-label="Dismiss"
        onClick={() => setStatus('idle')}
        className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
      >
        ✕
      </button>}
    </div>
  )
}
