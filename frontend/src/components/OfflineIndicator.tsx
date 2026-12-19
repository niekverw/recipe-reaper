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
    <div role="status" className="fixed top-16 left-0 right-0 z-50 bg-amber-100 text-amber-900 border-b border-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:border-amber-900">
      <div className="flex items-center justify-center py-2 px-4 text-sm font-medium">
        <ExclamationTriangleIcon className="w-4 h-4 mr-2" />
        You're offline.
        {lastSavedAt ? ` · showing data from ${formatRelativeTime(lastSavedAt, now)}` : ''}
        {pendingCount > 0 ? ` · ${pendingCount} change${pendingCount === 1 ? '' : 's'} waiting to sync` : ''}
      </div>
    </div>
  )
}

export default OfflineIndicator
