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
        className={`flex items-center justify-center ${sizeClass} rounded border transition-colors ${
          isSelected
            ? 'bg-green-500 border-green-500 text-white'
            : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400'
        } peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-blue-500`}
      >
        {isSelected ? (
          <CheckIcon className="w-3 h-3" />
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
      className="group flex items-center gap-3 py-2 pl-3 pr-1 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700"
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
          <div className={`text-sm font-medium ${
            item.isCompleted ? 'line-through text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-white'
          }`}>
            <span className="font-medium">
              {displayText}
            </span>
            {showOriginal && (
              <span className="text-gray-500 dark:text-gray-400 ml-1 font-normal">
                ({item.ingredient})
              </span>
            )}
          </div>
          {item.recipeName && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              From: {item.recipeName}
            </p>
          )}
        </div>
      </label>

      {pending && (
        <ClockIcon
          role="img"
          aria-label="Pending sync"
          className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-gray-500"
        />
      )}

      <button
        onClick={() => onDelete(item.id)}
        className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-gray-500 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:text-red-400 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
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

      const categoryId = item.category || 'OTHER'
      const category = getCategoryById(categoryId)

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
          <div className="w-8 h-8 border-4 border-gray-300 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading shopping list...</p>
          <p className="text-sm text-gray-500 dark:text-gray-500 mt-2 italic">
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
                <button
                  type="button"
                  onClick={() => void refreshShoppingList()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  <ArrowPathIcon className="w-4 h-4" />
                  Try Again
                </button>
              )}
            />
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Your list stays safe—give it another go in a moment.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-3 py-4 max-w-4xl mx-auto pb-20">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-gray-600 dark:text-gray-400">
            {totalCount === 0
              ? 'No items in your shopping list'
              : `${completedCount} of ${totalCount} shopping list items completed`
            }
          </p>
          {view.savedAt && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Last synced {formatRelativeTime(view.savedAt, now)}
            </p>
          )}
        </div>

        <div className="flex gap-3">
          {totalCount > 0 && (
            <button
              onClick={handleClearAll}
              className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {view.paused && (
        <div className="mb-4">
          <AlertBanner
            variant="warning"
            title="Sign in to sync"
            description={`${view.pendingCount} change${view.pendingCount === 1 ? '' : 's'} will be sent once you sign in again.`}
            actions={(
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
              >
                Sign in
              </button>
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
                <button
                  type="button"
                  onClick={retryFailed}
                  className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={discardFailed}
                  className="px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                >
                  Discard
                </button>
              </div>
            )}
          />
        </div>
      )}

      {/* Add Item Input */}
      <div className="mb-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
          <div className="flex gap-3">
            <input
              type="text"
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={handleManualItemKeyDown}
              placeholder="Add item to shopping list..."
              className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <button
              onClick={handleAddManualItem}
              disabled={!newItem.trim()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg transition-colors disabled:cursor-not-allowed flex items-center gap-2"
            >
              <PlusIcon className="w-4 h-4" />
              Add
            </button>
          </div>
        </div>
      </div>

      {totalCount === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4">
            <ShoppingBagIcon className="w-8 h-8 text-gray-400" />
          </div>
          <h2 className="text-xl font-semibold mb-2 text-gray-900 dark:text-white">Your shopping list is empty</h2>
          <p className="text-sm text-gray-500 dark:text-gray-500 mb-6 italic">
            {getRandomShoppingListHumor()}
          </p>
          <button
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
          >
            Browse Recipes
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sortedCategoryEntries.map(([categoryId, { category, items: categoryItems }]) => {
            const isCollapsed = collapsedCategories.has(categoryId)
            const totalInCategory = categoryItems.length

            return (
              <div key={categoryId} className="space-y-2">
                <button
                  onClick={() => toggleCategory(categoryId)}
                  className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="text-xl">{category.emoji}</div>
                    <div className="text-left">
                      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                        {category.name} ({totalInCategory})
                      </h2>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-500 dark:text-gray-400 bg-gray-200 dark:bg-gray-600 px-2 py-1 rounded">
                      {totalInCategory}
                    </span>
                    {isCollapsed ? (
                      <ChevronRightIcon className="w-5 h-5 text-gray-400" />
                    ) : (
                      <ChevronDownIcon className="w-5 h-5 text-gray-400" />
                    )}
                  </div>
                </button>
                {!isCollapsed && (
                  <div className="space-y-2 pl-3">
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
              </div>
            )
          })}

          {/* Completed Items Section */}
          {completedItems.length > 0 && (
            <div className="space-y-2">
              <div className="w-full flex items-center justify-between px-3 py-2 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
                <div className="flex items-center gap-3">
                  <div className="text-xl">✅</div>
                  <div className="text-left">
                    <h2 className="text-lg font-semibold text-green-800 dark:text-green-200">
                      Completed ({completedItems.length})
                    </h2>
                  </div>
                </div>
                <span className="text-sm font-medium text-green-700 dark:text-green-300 bg-green-100 dark:bg-green-800 px-2 py-1 rounded">
                  {completedItems.length}
                </span>
              </div>
              <div className="space-y-2 pl-3">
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
            </div>
          )}

        </div>
      )}

      {/* Clear All Button at Bottom */}
      {totalCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 z-40 safe-area-inset-bottom shadow-lg">
          <div className="flex items-center py-1">
            <button
              onClick={handleClearAll}
              className="flex-1 flex flex-col items-center gap-0 px-2 py-1 text-gray-600 dark:text-gray-400 hover:bg-red-500 hover:text-white dark:hover:bg-red-600 dark:hover:text-white transition-colors"
            >
              <TrashIcon className="w-4 h-4" />
              <span className="text-[10px] font-medium">Clear All</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}