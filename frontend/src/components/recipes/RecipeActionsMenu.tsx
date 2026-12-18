import { memo, useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DocumentDuplicateIcon, EllipsisVerticalIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import type { Recipe } from '../../services/api'

export interface RecipeActionsMenuProps {
  recipe: Pick<Recipe, 'id' | 'name' | 'canEdit'>
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onCopy: (id: string) => void
  className?: string
}

const MENU_WIDTH = 192
const ITEM_HEIGHT = 44

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2'

/**
 * Tiny headless actions menu (mobile). Rendered in a portal with fixed positioning so
 * card containment (content-visibility) can't clip it.
 */
export const RecipeActionsMenu = memo(function RecipeActionsMenu({
  recipe, onEdit, onDelete, onCopy, className = ''
}: RecipeActionsMenuProps) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const open = pos !== null

  const items = recipe.canEdit
    ? [
        { label: 'Duplicate', icon: DocumentDuplicateIcon, run: onCopy },
        { label: 'Edit', icon: PencilIcon, run: onEdit },
        { label: 'Delete', icon: TrashIcon, run: onDelete }
      ]
    : [{ label: 'Copy to my recipes', icon: DocumentDuplicateIcon, run: onCopy }]

  const close = useCallback((restoreFocus = false) => {
    setPos(null)
    if (restoreFocus) buttonRef.current?.focus()
  }, [])

  const toggle = () => {
    if (open) return close()
    const rect = buttonRef.current!.getBoundingClientRect()
    const height = items.length * ITEM_HEIGHT + 8
    const top = rect.bottom + height + 8 > window.innerHeight ? rect.top - height - 4 : rect.bottom + 4
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8))
    setPos({ top, left })
  }

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close(true)
      } else if (e.key === 'Tab') {
        close()
      }
    }
    const dismiss = () => close()
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [open, close])

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const els = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    const i = els.indexOf(document.activeElement as HTMLElement)
    let next = -1
    if (e.key === 'ArrowDown') next = (i + 1) % els.length
    else if (e.key === 'ArrowUp') next = (i - 1 + els.length) % els.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = els.length - 1
    if (next >= 0) {
      e.preventDefault()
      els[next].focus()
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Actions for ${recipe.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          toggle()
        }}
        className={`relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-full before:absolute before:-inset-1.5 before:content-[''] text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700 ${ring} ${className}`}
      >
        <EllipsisVerticalIcon className="h-5 w-5" />
      </button>
      {pos && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={`Actions for ${recipe.name}`}
          onKeyDown={onMenuKeyDown}
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: MENU_WIDTH }}
          className="z-[60] rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
        >
          {items.map(({ label, icon: Icon, run }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={() => {
                close()
                run(recipe.id)
              }}
              className={`flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm text-gray-800 hover:bg-gray-100 focus-visible:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus-visible:bg-gray-700 focus-visible:outline-none ${
                label === 'Delete' ? 'text-red-600 dark:text-red-400' : ''
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  )
})
