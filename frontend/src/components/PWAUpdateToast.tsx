import { useEffect, useRef, useState } from 'react'

type Status = 'idle' | 'needRefresh' | 'offlineReady'

/**
 * Registers the service worker after page load/idle and shows a small toast
 * when a new version is waiting. The page only reloads on explicit user click.
 */
export default function PWAUpdateToast() {
  const [status, setStatus] = useState<Status>('idle')
  const updateRef = useRef<((reload?: boolean) => Promise<void>) | null>(null)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

    let cancelled = false
    const register = async () => {
      try {
        const { registerSW } = await import('virtual:pwa-register')
        if (cancelled) return
        updateRef.current = registerSW({
          immediate: false,
          onNeedRefresh: () => setStatus('needRefresh'),
          onOfflineReady: () => {
            console.info('[PWA] App ready for offline use.')
            setStatus('offlineReady')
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
            onClick={() => void updateRef.current?.(true)}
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
