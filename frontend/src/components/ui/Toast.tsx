/**
 * Toast system (no dependencies).
 *
 * API:
 *   const { toast, dismiss } = useToast()
 *   const id = toast({
 *     message: 'Recipe deleted',
 *     variant: 'success' | 'error' | 'info',   // default 'info'
 *     action: { label: 'Undo', onClick: () => ... },  // optional; clicking also dismisses
 *     duration: 5000,                           // ms; default 5000 (8000 for error); 0 = sticky
 *     onClose: (reason) => ...,                 // 'timeout' | 'action' | 'dismiss' | 'evicted'
 *   })
 *
 * Max 3 visible (oldest evicted). Errors use an assertive live region, others polite.
 * Bottom-center on mobile, bottom-right on desktop. Without a provider, toast() is a no-op.
 * Mount <ToastProvider> inside the Router (done in App.tsx).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

export type ToastVariant = 'success' | 'error' | 'info'
export type ToastCloseReason = 'timeout' | 'action' | 'dismiss' | 'evicted'

export interface ToastOptions {
  message: ReactNode
  variant?: ToastVariant
  action?: { label: string; onClick: () => void }
  duration?: number
  onClose?: (reason: ToastCloseReason) => void
}

interface ToastItem extends ToastOptions { id: number; variant: ToastVariant }

interface ToastApi {
  toast: (options: ToastOptions) => number
  dismiss: (id: number) => void
}

const MAX_TOASTS = 3
const noop: ToastApi = { toast: () => -1, dismiss: () => {} }
const ToastContext = createContext<ToastApi>(noop)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const itemsRef = useRef<ToastItem[]>([])
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const nextId = useRef(1)

  const commit = (next: ToastItem[]) => { itemsRef.current = next; setItems(next) }

  const close = useCallback((id: number, reason: ToastCloseReason) => {
    const item = itemsRef.current.find(t => t.id === id)
    if (!item) return
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
    commit(itemsRef.current.filter(t => t.id !== id))
    item.onClose?.(reason)
  }, [])

  const toast = useCallback((options: ToastOptions) => {
    const id = nextId.current++
    const variant = options.variant ?? 'info'
    const item: ToastItem = { ...options, id, variant }
    commit([...itemsRef.current, item])
    // Evict oldest beyond the cap
    while (itemsRef.current.length > MAX_TOASTS) close(itemsRef.current[0].id, 'evicted')
    const duration = options.duration ?? (variant === 'error' ? 8000 : 5000)
    if (duration > 0) timers.current.set(id, setTimeout(() => close(id, 'timeout'), duration))
    return id
  }, [close])

  const dismiss = useCallback((id: number) => close(id, 'dismiss'), [close])

  useEffect(() => {
    const t = timers.current
    return () => { t.forEach(clearTimeout); t.clear() }
  }, [])

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss])
  const polite = items.filter(t => t.variant !== 'error')
  const assertive = items.filter(t => t.variant === 'error')

  const renderItem = (t: ToastItem) => (
    <div
      key={t.id}
      className={`pointer-events-auto flex items-center gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
        t.variant === 'error'
          ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
          : t.variant === 'success'
            ? 'border-green-200 bg-green-50 text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-100'
            : 'border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100'
      }`}
    >
      <span className="flex-1">{t.message}</span>
      {t.action && (
        <button
          type="button"
          onClick={() => { t.action!.onClick(); close(t.id, 'action') }}
          className="min-h-9 rounded-md px-3 font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {t.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => close(t.id, 'dismiss')}
        className="min-h-9 min-w-9 rounded-md text-gray-500 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:text-gray-100"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:items-end">
        <div aria-live="polite" role="status" className="flex w-full max-w-md flex-col gap-2">{polite.map(renderItem)}</div>
        <div aria-live="assertive" role="alert" className="flex w-full max-w-md flex-col gap-2">{assertive.map(renderItem)}</div>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  return useContext(ToastContext)
}
