import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ShoppingBagIcon,
  CheckIcon,
  TrashIcon,
  ArrowPathIcon,
  PlusIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon
} from '@heroicons/react/24/outline'
import type { ShoppingListItem } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import { getCategoryById, IngredientCategory } from '../utils/categories'
import { getRandomLoadingHumor, getRandomShoppingListHumor } from '../utils/humor'
import AlertBanner from '../components/AlertBanner'
import { Button, Spinner } from '../components/ui/Button'
import { FIELD } from '../components/ui/fieldStyles'
import { useToast } from '../components/ui/Toast'
import {
  useShoppingList, refresh as refreshShoppingList, addManualItem, toggleItem, deleteItem, clearItems,
  type ClearHandle,
} from '../offline/shoppingListStore'
import { retryFailed, discardFailed } from '../offline/outbox'
import { formatRelativeTime, useNow } from '../offline/relativeTime'

interface CustomCheckboxProps {
  id: string
  size?: 'sm' | 'md' | 'lg'
  isSelected: boolean
  onValueChange: () => void
}

function CustomCheckbox({ id, size = 'md', isSelected, onValueChange }: CustomCheckboxProps) {
  const sizeClass = size === 'sm' ? 'w-4 h-4' : size === 'md' ? 'w-5 h-5' : 'w-6 h-6'

  return (
    <span className="inline-flex items-center justify-center flex-shrink-0">
      <input
        id={id}
        type="checkbox"
        checked={isSelected}
        onChange={() => onValueChange()}
        className="sr-only peer"
      />
      <span
        aria-hidden="true"
        className={`flex items-center justify-center ${sizeClass} rounded-[5px] ring-1 ring-inset transition-colors ${
          isSelected
            ? 'bg-accent-600 ring-accent-600 text-white dark:bg-accent-500 dark:ring-accent-500 dark:text-stone-950'
            : 'bg-surface ring-stone-300 dark:ring-stone-600'
        } peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-600`}
      >
        {isSelected ? (
          <CheckIcon className="w-3 h-3 stroke-[2.5]" />
        ) : null}
      </span>
    </span>
  )
}

interface ShoppingListItemProps {
  item: ShoppingListItem
  pending?: boolean
  onToggle: (id: string, completed: boolean) => void
  onDelete: (id: string) => void
}

function ShoppingListItemComponent({ item, pending, onToggle, onDelete }: ShoppingListItemProps) {
  // Use displayName if available, otherwise fall back to description, then ingredient
  const displayText = item.displayName || item.description || item.ingredient

  // Show original ingredient in parentheses only if we genuinely simplified it
  const normalizedDisplayName = item.displayName?.replace(/\s+/g, ' ').trim().toLowerCase() ?? null
  const normalizedIngredient = item.ingredient?.replace(/\s+/g, ' ').trim().toLowerCase() ?? null
  const displayIncludesQuantity = item.displayName ? /\d/.test(item.displayName) : false

  const showOriginal = Boolean(
    item.displayName &&
    normalizedDisplayName &&
    normalizedIngredient &&
    normalizedDisplayName !== normalizedIngredient &&
    !displayIncludesQuantity
  )
  const checkboxId = useMemo(() => `shopping-item-${item.id}`, [item.id])

  const handleToggle = useCallback(() => {
    onToggle(item.id, !item.isCompleted)
  }, [item.id, item.isCompleted, onToggle])

  const handleContainerClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    if (target.closest('button')) {
      return
    }
    handleToggle()
  }, [handleToggle])

  return (
    <div
      className="group flex min-h-12 items-center gap-3 py-1.5 pl-4 pr-1"
      onClick={handleContainerClick}
    >
      <label
        htmlFor={checkboxId}
        className="flex items-center gap-3 flex-1 cursor-pointer"
      >
        <CustomCheckbox
          id={checkboxId}
          isSelected={item.isCompleted}
          onValueChange={handleToggle}
        />

        <div className="flex-1 min-w-0">
          <div className={`text-[0.9375rem] leading-6 ${
            item.isCompleted ? 'line-through decoration-stone-300 text-stone-400 dark:text-stone-500 dark:decoration-stone-600' : 'text-stone-900 dark:text-stone-50'
          }`}>
            <span>
              {displayText}
            </span>
            {showOriginal && (
              <span className="text-stone-500 dark:text-stone-400 ml-1 font-normal">
                ({item.ingredient})
              </span>
            )}
          </div>
          {item.recipeName && (
            <p className="truncate text-xs text-stone-500 dark:text-stone-400">
              From: {item.recipeName}
            </p>
          )}
        </div>
      </label>

      {pending && (
        <ClockIcon
          role="img"
          aria-label="Pending sync"
          className="w-4 h-4 flex-shrink-0 text-stone-400 dark:text-stone-500"
        />
      )}

      <button
        onClick={() => onDelete(item.id)}
        className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-red-50 hover:text-red-700 dark:text-stone-500 dark:hover:bg-red-500/10 dark:hover:text-red-400 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
        aria-label="Delete item"
      >
        <TrashIcon className="w-4 h-4" />
      </button>
    </div>
  )
}

export default function ShoppingListPage() {
  const { user, isLoading: authLoading } = useAuth()
  const navigate = useNavigate()
  const { toast, dismiss } = useToast()
  const view = useShoppingList()
  const now = useNow()
  const items = useMemo(() => view.items ?? [], [view.items])
  const [newItem, setNewItem] = useState('')
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set())

  useEffect(() => {
    // Don't bounce to /login while the session is still being checked or while offline
    if (!user && !authLoading && navigator.onLine) {
      navigate('/login')
    }
  }, [user, authLoading, navigate])

  // Refresh from the server on mount (once the persisted state is loaded), focus and reconnect
  const ready = view.ready
  useEffect(() => {
    if (!user || !ready) return
    void refreshShoppingList()
    const onFocus = () => { if (document.visibilityState === 'visible') void refreshShoppingList() }
    window.addEventListener('online', onFocus)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      window.removeEventListener('online', onFocus)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [user, ready])

  const handleToggleItem = useCallback((id: string, completed: boolean) => {
    toggleItem(id, completed)
  }, [])

  const handleDeleteItem = useCallback((id: string) => {
    deleteItem(id)
  }, [])

  // Clear-all = delete ops for exactly the items shown now (items added later, e.g. by another
  // household member, survive). The ops are held until the Undo toast closes; Undo drops them.
  const pendingClear = useRef<{ toastId: number; handle: ClearHandle } | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items

  const commitPendingClear = useCallback(() => {
    const pending = pendingClear.current
    if (!pending) return
    pendingClear.current = null
    pending.handle.commit()
  }, [])

  const handleClearAll = useCallback(() => {
    const snapshot = itemsRef.current
    if (snapshot.length === 0) return
    commitPendingClear()

    const handle = clearItems(snapshot.map(i => i.id))
    const pending = { toastId: -1, handle }
    pendingClear.current = pending
    pending.toastId = toast({
      message: `Cleared ${snapshot.length} item${snapshot.length === 1 ? '' : 's'}`,
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: () => {
          if (pendingClear.current === pending) pendingClear.current = null
          handle.undo()
        }
      },
      onClose: (reason) => {
        if (reason === 'action') return
        if (pendingClear.current === pending) pendingClear.current = null
        handle.commit()
      }
    })
    if (pending.toastId === -1) commitPendingClear() // no toast provider: nothing to undo
  }, [toast, commitPendingClear])

  useEffect(() => {
    const onPageHide = () => commitPendingClear()
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      const pending = pendingClear.current
      if (pending) dismiss(pending.toastId)
      commitPendingClear()
    }
  }, [dismiss, commitPendingClear])

  const handleAddManualItem = useCallback(() => {
    const trimmedItem = newItem.trim()
    if (!trimmedItem) return
    // Make sure a pending clear is committed first, so it can't affect the new item
    commitPendingClear()
    addManualItem(trimmedItem)
    setNewItem('')
  }, [newItem, commitPendingClear])

  const handleManualItemKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      handleAddManualItem()
    }
  }, [handleAddManualItem])

  const { completedItems, sortedCategoryEntries } = useMemo(() => {
    const completed: ShoppingListItem[] = []
    const grouped: Record<string, { category: IngredientCategory; items: ShoppingListItem[] }> = {}

    items.forEach(item => {
      if (item.isCompleted) {
        completed.push(item)
        return
      }

      // Unknown/legacy ids resolve to OTHER, so they share one "Other" section
      const category = getCategoryById(item.category || 'OTHER')
      const categoryId = category.id

      if (!grouped[categoryId]) {
        grouped[categoryId] = { category, items: [] }
      }
      grouped[categoryId].items.push(item)
    })

    const sortedEntries = Object.entries(grouped).sort(([, a], [, b]) =>
      a.category.sortOrder - b.category.sortOrder
    )

    return {
      completedItems: completed,
      sortedCategoryEntries: sortedEntries
    }
  }, [items])

  const totalCount = items.length
  const completedCount = completedItems.length

  const toggleCategory = useCallback((categoryId: string) => {
    setCollapsedCategories(prev => {
      const newSet = new Set(prev)
      if (newSet.has(categoryId)) {
        newSet.delete(categoryId)
      } else {
        newSet.add(categoryId)
      }
      return newSet
    })
  }, [])

  const loading = view.items === null && (!view.ready || view.loading)
  const error = view.items === null && view.ready && !view.loading ? view.error : null

  if (loading) {
    return (
      <div className="px-4 py-8 max-w-4xl mx-auto">
        <div className="text-center py-20">
          <Spinner className="mx-auto mb-4 size-6 text-stone-400" />
          <p className="text-stone-600 dark:text-stone-400">Loading shopping list...</p>
          <p className="text-sm text-stone-500 dark:text-stone-500 mt-2">
            {getRandomLoadingHumor()}
          </p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="px-4 py-8 max-w-4xl mx-auto">
        <div className="py-20">
          <div className="max-w-md mx-auto space-y-6 text-center">
            <AlertBanner
              variant="error"
              title="Error loading shopping list"
              description={error}
              actions={(
                <Button variant="secondary" size="sm" icon={ArrowPathIcon} onClick={() => void refreshShoppingList()}>
                  Try Again
                </Button>
              )}
            />
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Your list stays safe—give it another go in a moment.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 pt-5 sm:pt-8 max-w-3xl mx-auto pb-24">
      {/* Header */}
      <div className="mb-6 flex items-end justify-between gap-4 border-b border-stone-200 pb-4 dark:border-stone-800">
        <div>
          <h1 className="text-title text-stone-900 dark:text-stone-50">Shopping List</h1>
          <p className="mt-1 text-sm tabular-nums text-stone-500 dark:text-stone-400">
            {totalCount === 0
              ? 'No items in your shopping list'
              : `${completedCount} of ${totalCount} shopping list items completed`
            }
            {view.savedAt && (
              <span className="block text-xs sm:inline sm:before:mx-1.5 sm:before:content-['·']">
                Last synced {formatRelativeTime(view.savedAt, now)}
              </span>
            )}
          </p>
          {totalCount > 0 && (
            <div className="mt-3 h-1 w-40 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" aria-hidden="true">
              <div className="h-full rounded-full bg-accent-600 dark:bg-accent-400" style={{ width: `${(completedCount / totalCount) * 100}%` }} />
            </div>
          )}
        </div>

        {totalCount > 0 && (
          <Button variant="ghost" size="sm" icon={TrashIcon} onClick={handleClearAll} className="max-sm:hidden hover:!text-red-700 dark:hover:!text-red-400">
            Clear All
          </Button>
        )}
      </div>

      {view.paused && (
        <div className="mb-4">
          <AlertBanner
            variant="warning"
            title="Sign in to sync"
            description={`${view.pendingCount} change${view.pendingCount === 1 ? '' : 's'} will be sent once you sign in again.`}
            actions={(
              <Button variant="secondary" size="sm" onClick={() => navigate('/login')}>
                Sign in
              </Button>
            )}
          />
        </div>
      )}

      {view.failed.length > 0 && (
        <div className="mb-4">
          <AlertBanner
            variant="error"
            title={`${view.failed.length} change${view.failed.length === 1 ? '' : 's'} could not be synced`}
            description={view.failed[0].error}
            actions={(
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={retryFailed}>
                  Retry
                </Button>
                <Button variant="ghost" size="sm" onClick={discardFailed}>
                  Discard
                </Button>
              </div>
            )}
          />
        </div>
      )}

      {/* Add Item Input */}
      <div className="mb-8">
        <div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={handleManualItemKeyDown}
              placeholder="Add item to shopping list..."
              className={`${FIELD} h-10 flex-1`}
            />
            <Button variant="primary" icon={PlusIcon} onClick={handleAddManualItem} disabled={!newItem.trim()} className="!h-10">
              Add
            </Button>
          </div>
        </div>
      </div>

      {totalCount === 0 ? (
        <div className="text-center py-20">
          <div className="w-12 h-12 bg-stone-900/[0.04] dark:bg-white/[0.06] rounded-full flex items-center justify-center mx-auto mb-4">
            <ShoppingBagIcon className="w-6 h-6 text-stone-400" aria-hidden="true" />
          </div>
          <h2 className="text-heading mb-2 text-stone-900 dark:text-stone-50">Your shopping list is empty</h2>
          <p className="text-sm text-stone-500 dark:text-stone-400 mb-6">
            {getRandomShoppingListHumor()}
          </p>
          <Button variant="primary" onClick={() => navigate('/')}>
            Browse Recipes
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {sortedCategoryEntries.map(([categoryId, { category, items: categoryItems }]) => {
            const isCollapsed = collapsedCategories.has(categoryId)
            const totalInCategory = categoryItems.length

            return (
              <section key={categoryId} className="space-y-2">
                <button
                  onClick={() => toggleCategory(categoryId)}
                  aria-expanded={!isCollapsed}
                  className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between rounded-lg px-2 py-1.5 transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-base" aria-hidden="true">{category.emoji}</span>
                    <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.08em] text-stone-600 dark:text-stone-300">
                      {category.name}
                    </h2>
                    <span className="text-xs tabular-nums text-stone-400 dark:text-stone-500">{totalInCategory}</span>
                  </div>
                  {isCollapsed ? (
                    <ChevronRightIcon className="w-4 h-4 text-stone-400" aria-hidden="true" />
                  ) : (
                    <ChevronDownIcon className="w-4 h-4 text-stone-400" aria-hidden="true" />
                  )}
                </button>
                {!isCollapsed && (
                  <div className="divide-y divide-stone-200/80 overflow-hidden rounded-xl border border-stone-200 bg-surface dark:divide-stone-800 dark:border-stone-800">
                    {categoryItems.map(item => (
                      <ShoppingListItemComponent
                        key={item.id}
                        item={item}
                        pending={view.pendingIds.has(item.id)}
                        onToggle={handleToggleItem}
                        onDelete={handleDeleteItem}
                      />
                    ))}
                  </div>
                )}
              </section>
            )
          })}

          {/* Completed Items Section */}
          {completedItems.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-2.5 px-0 py-1.5">
                <CheckIcon className="h-4 w-4 text-accent-600 dark:text-accent-400" aria-hidden="true" />
                <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.08em] text-stone-600 dark:text-stone-300">
                  Completed
                </h2>
                <span className="text-xs tabular-nums text-stone-400 dark:text-stone-500">{completedItems.length}</span>
              </div>
              <div className="divide-y divide-stone-200/80 overflow-hidden rounded-xl border border-stone-200 bg-surface/60 dark:divide-stone-800 dark:border-stone-800">
                {completedItems.map(item => (
                  <ShoppingListItemComponent
                    key={item.id}
                    item={item}
                    pending={view.pendingIds.has(item.id)}
                    onToggle={handleToggleItem}
                    onDelete={handleDeleteItem}
                  />
                ))}
              </div>
            </section>
          )}

        </div>
      )}

      {/* Clear All Button at Bottom */}
      {totalCount > 0 && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 bg-surface border-t border-stone-200 dark:border-stone-800 z-40 safe-area-inset-bottom">
          <div className="flex items-center px-4 py-2.5">
            <Button variant="secondary" size="lg" icon={TrashIcon} fullWidth onClick={handleClearAll} className="!text-red-700 dark:!text-red-400">
              Clear All
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}