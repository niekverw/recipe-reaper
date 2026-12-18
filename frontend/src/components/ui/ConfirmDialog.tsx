/**
 * ConfirmDialog + promise-based confirm hook (no dependencies).
 *
 * API:
 *   // App is wrapped in <ConfirmProvider> (mounted in App.tsx)
 *   const confirm = useConfirm()
 *   if (await confirm({
 *     title: 'Delete this recipe?',
 *     description: 'This cannot be undone.',   // optional
 *     confirmLabel: 'Delete',                  // default 'Confirm'
 *     cancelLabel: 'Cancel',                   // default 'Cancel'
 *     tone: 'danger',                          // 'danger' | 'default'
 *   })) { ...do it... }
 *
 * Resolves true on confirm, false on cancel / Escape / backdrop click.
 * Built on native <dialog>.showModal() (focus trap, Escape, inert background).
 * Danger tone focuses Cancel first. Without a provider, useConfirm falls back to window.confirm.
 *
 * Example for RecipesPage migration:
 *   const confirm = useConfirm()
 *   if (!(await confirm({ title: 'Delete this recipe?', confirmLabel: 'Delete', tone: 'danger' }))) return
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export interface ConfirmOptions {
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'default'
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

interface ConfirmDialogProps extends ConfirmOptions {
  open: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', tone = 'default', onConfirm, onCancel
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      ;(tone === 'danger' ? cancelRef.current : confirmRef.current)?.focus()
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [open, tone])

  const titleId = 'confirm-dialog-title'
  const descId = 'confirm-dialog-desc'
  const confirmClass = tone === 'danger'
    ? 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-500 text-white'
    : 'bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500 text-white'

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => { e.preventDefault(); onCancel() }}
      onClick={(e) => { if (e.target === ref.current) onCancel() }}
      className="m-auto w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-gray-200 bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 transition-opacity duration-150 motion-reduce:transition-none"
    >
      {open && (
        <div className="p-5">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          {description && <p id={descId} className="mt-2 text-sm text-gray-600 dark:text-gray-300">{description}</p>}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              ref={cancelRef}
              type="button"
              onClick={onCancel}
              className="min-h-11 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              {cancelLabel}
            </button>
            <button
              ref={confirmRef}
              type="button"
              onClick={onConfirm}
              className={`min-h-11 rounded-lg px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 ${confirmClass}`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}

const ConfirmContext = createContext<ConfirmFn | null>(null)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((v: boolean) => void) | null>(null)
  const lastFocus = useRef<HTMLElement | null>(null)

  const confirm = useCallback<ConfirmFn>((opts) => {
    // A new request supersedes a pending one (resolves it as cancelled)
    resolver.current?.(false)
    lastFocus.current = document.activeElement as HTMLElement | null
    setOptions(opts)
    return new Promise<boolean>((resolve) => { resolver.current = resolve })
  }, [])

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
    setOptions(null)
    lastFocus.current?.focus?.()
  }, [])

  useEffect(() => () => { resolver.current?.(false) }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <ConfirmDialog
        open={options !== null}
        title={options?.title ?? ''}
        description={options?.description}
        confirmLabel={options?.confirmLabel}
        cancelLabel={options?.cancelLabel}
        tone={options?.tone}
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
      />
    </ConfirmContext.Provider>
  )
}

const fallbackConfirm: ConfirmFn = async ({ title, description }) =>
  window.confirm(typeof description === 'string' ? `${title}\n${description}` : title)

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext) ?? fallbackConfirm
}
