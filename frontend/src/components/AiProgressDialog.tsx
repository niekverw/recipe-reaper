import { useEffect, useRef } from 'react'
import { Button, Spinner } from './ui/Button'
import {
  type AiProgressKind, STILL_WORKING_MESSAGE, getProgressTitle, getStageText, showBackupNotice, useElapsedSeconds
} from '../utils/aiProgress'

interface AiProgressDialogProps {
  kind: AiProgressKind
  /** Source host, used in the re-import title. */
  host?: string
  onCancel: () => void
}

/**
 * Modal progress dialog for slow AI requests (native <dialog>, like ConfirmDialog).
 * Mount it only while a request is in flight; it opens on mount and closes on unmount.
 */
export default function AiProgressDialog({ kind, host, onCancel }: AiProgressDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const elapsed = useElapsedSeconds(true)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    }
    cancelRef.current?.focus()
    return () => {
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close()
        else dialog.removeAttribute('open')
      }
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-modal="true"
      aria-labelledby="ai-progress-title"
      onCancel={(e) => { e.preventDefault(); onCancel() }}
      className="m-auto w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-stone-200 bg-surface p-0 text-stone-900 shadow-[0_16px_40px_-16px_rgb(28_25_23/0.35)] backdrop:bg-stone-950/45 dark:border-stone-700 dark:text-stone-100"
    >
      <div className="p-6">
        <div className="flex items-center gap-3">
          <Spinner className="size-6 shrink-0 text-accent-600 dark:text-accent-400" />
          <h2 id="ai-progress-title" className="text-heading">{getProgressTitle(kind, host)}</h2>
        </div>
        <div role="status" aria-live="polite" className="mt-4 space-y-2 text-sm">
          <p className="text-stone-700 dark:text-stone-200">{getStageText(kind, elapsed)}</p>
          {showBackupNotice(elapsed) && (
            <p className="text-stone-500 dark:text-stone-400">{STILL_WORKING_MESSAGE}</p>
          )}
        </div>
        <p className="mt-3 text-xs tabular-nums text-stone-500 dark:text-stone-400" data-testid="ai-progress-elapsed">
          {elapsed}s
        </p>
        <div className="mt-5 flex justify-end">
          <Button ref={cancelRef} variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </dialog>
  )
}
