import { ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline'
import { useOptionalOffline } from '../contexts/OfflineContext'
import { formatRelativeTime, useNow } from '../offline/relativeTime'

function OfflineIndicator() {
  const offlineContext = useOptionalOffline()
  const now = useNow()

  if (!offlineContext) {
    return null
  }

  const { isOnline, pendingCount, lastSavedAt } = offlineContext

  if (isOnline) {
    if (pendingCount === 0) return null
    return (
      <div role="status" className="fixed top-16 left-0 right-0 z-50 bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900">
        <div className="flex items-center justify-center py-2 px-4 text-sm font-medium">
          <ArrowPathIcon className="w-4 h-4 mr-2 animate-spin" />
          Syncing {pendingCount} change{pendingCount === 1 ? '' : 's'}…
        </div>
      </div>
    )
  }

  return (
    <>
      <div role="status" className="fixed top-16 left-0 right-0 z-50 h-9 bg-amber-100 text-amber-900 border-b border-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:border-amber-900">
        <div className="flex h-full items-center justify-center px-4 text-sm font-medium">
          <ExclamationTriangleIcon className="w-4 h-4 mr-2 shrink-0" />
          <span className="truncate">
            You're offline
            {pendingCount > 0 ? ` · ${pendingCount} change${pendingCount === 1 ? '' : 's'} waiting to sync` : ''}
            {lastSavedAt ? ` · data from ${formatRelativeTime(lastSavedAt, now)}` : ''}
          </span>
        </div>
      </div>
      {/* The bar is fixed: keep its height free so it doesn't cover the page */}
      <div aria-hidden="true" className="h-9" />
    </>
  )
}

export default OfflineIndicator
