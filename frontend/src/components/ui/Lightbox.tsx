import { useEffect, useRef } from 'react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { IconButton } from './Button'

/** A photo full screen. Click anywhere, the close button or Escape closes it. Mount it only while it is open. */
export function Lightbox({ src, alt, caption, onClose }: { src: string; alt: string; caption?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.open) return
    // Remember what had focus so it can go back there on close (the dialog is unmounted while open)
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={alt}
      // stopPropagation: Escape and clicks must not reach a dialog this one is rendered inside (e.g. comments)
      onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose() }}
      onClick={(e) => { e.stopPropagation(); onClose() }}
      className="m-0 h-dvh max-h-none w-screen max-w-none flex-col items-center justify-center gap-3 bg-transparent p-4 backdrop:bg-stone-950/90 open:flex"
    >
      <IconButton icon={XMarkIcon} label="Close photo" variant="secondary" onClick={onClose} className="!absolute right-3 top-3 !rounded-full" />
      <img src={src} alt={alt} className="max-h-[88dvh] max-w-full rounded-xl object-contain" />
      {caption && <p className="text-sm text-stone-200">{caption}</p>}
    </dialog>
  )
}
