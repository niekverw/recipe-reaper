import { useEffect, useRef } from 'react'
import { Button } from '../../../components/ui/Button'
import ChangesDiff from './ChangesDiff'
import type { RecipeFormData } from '../types'

interface ChangesDialogProps {
  open: boolean
  onClose: () => void
  saved: RecipeFormData | null
  current: RecipeFormData
}

/** Modal (native <dialog>, like ConfirmDialog) listing what differs from the saved recipe. */
const ChangesDialog = ({ open, onClose, saved, current }: ChangesDialogProps) => {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby="changes-dialog-title"
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className="m-auto w-[calc(100vw-2rem)] max-w-2xl rounded-2xl border border-stone-200 bg-surface p-0 text-stone-900 shadow-[0_16px_40px_-16px_rgb(28_25_23/0.35)] backdrop:bg-stone-950/45 dark:border-stone-700 dark:text-stone-100"
    >
      {open && saved && (
        <div className="flex max-h-[85dvh] flex-col p-6">
          <h2 id="changes-dialog-title" className="text-heading">Changes</h2>
          <div className="mt-4 overflow-y-auto">
            <ChangesDiff saved={saved} current={current} open={open} />
          </div>
          <div className="mt-5 flex justify-end">
            <Button variant="secondary" onClick={onClose}>Close</Button>
          </div>
        </div>
      )}
    </dialog>
  )
}

export default ChangesDialog
