import { useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react'
import { EllipsisVerticalIcon } from '@heroicons/react/24/outline'
import { IconButton } from './Button'

interface Props {
  /** Name of the "⋯" button and of the menu, e.g. "Friend actions" */
  label: string
  /** The one menu item */
  itemLabel: string
  itemIcon: ComponentType<SVGProps<SVGSVGElement>>
  onSelect: () => void
  busy?: boolean
  /** `below` the button, or `beside` it (to its left) when the surroundings would clip a menu below */
  placement?: 'below' | 'beside'
  size?: 'sm' | 'md'
}

const PLACE = {
  below: 'right-0 top-full mt-1',
  beside: 'right-full top-0 mr-1'
}

/** A "⋯" button that opens a menu with one (destructive) item. Escape closes only this menu, not a dialog around it. */
export function OneItemMenu({ label, itemLabel, itemIcon: ItemIcon, onSelect, busy = false, placement = 'below', size }: Props) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  return (
    <div
      ref={wrapRef}
      className="relative shrink-0"
      onKeyDown={(e) => {
        if (open && (e.key === 'Escape' || e.key === 'Tab')) {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            buttonRef.current?.focus()
          }
          setOpen(false)
        }
      }}
    >
      <IconButton
        ref={buttonRef}
        icon={EllipsisVerticalIcon}
        label={label}
        size={size}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(o => !o)}
      />
      {open && (
        <div role="menu" aria-label={label} className={`absolute ${PLACE[placement]} z-20 w-48 rounded-xl border border-stone-200 bg-surface p-1 shadow-[0_8px_24px_-12px_rgb(28_25_23/0.25)] dark:border-stone-700 dark:shadow-none`}>
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onSelect() }}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-red-700 hover:bg-stone-100 focus-visible:bg-stone-100 focus-visible:outline-none dark:text-red-400 dark:hover:bg-stone-800 dark:focus-visible:bg-stone-800"
          >
            <ItemIcon className="size-[1.125rem]" aria-hidden="true" />
            {itemLabel}
          </button>
        </div>
      )}
    </div>
  )
}
