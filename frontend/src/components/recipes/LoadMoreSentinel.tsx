import { useInfiniteScroll } from '../../hooks/useInfiniteScroll'

interface Props {
  hasNextPage: boolean
  isFetchingNextPage: boolean
  isError?: boolean
  total: number
  onLoadMore: () => void
}

export function LoadMoreSentinel({ hasNextPage, isFetchingNextPage, isError = false, total, onLoadMore }: Props) {
  const ref = useInfiniteScroll<HTMLDivElement>({
    // Don't auto-retry after a failure; the user retries explicitly
    enabled: hasNextPage && !isFetchingNextPage && !isError,
    onLoadMore
  })

  if (isError && !isFetchingNextPage) {
    return (
      <div className="py-6 text-center text-sm text-gray-600 dark:text-gray-400" role="alert">
        Couldn't load more —{' '}
        <button
          type="button"
          onClick={onLoadMore}
          className="rounded-sm font-medium text-blue-600 underline underline-offset-2 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:text-blue-400 dark:hover:text-blue-300"
        >
          Retry
        </button>
      </div>
    )
  }

  if (!hasNextPage && !isFetchingNextPage) {
    if (total <= 0) return null
    return (
      <div className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
        You've reached the end · {total} {total === 1 ? 'recipe' : 'recipes'}
      </div>
    )
  }

  return (
    <div ref={ref} className="py-6 text-center text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
      {isFetchingNextPage ? 'Loading more recipes...' : <span aria-hidden="true">&nbsp;</span>}
    </div>
  )
}
