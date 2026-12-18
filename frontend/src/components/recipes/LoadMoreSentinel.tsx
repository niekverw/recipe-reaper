import { useInfiniteScroll } from '../../hooks/useInfiniteScroll'

interface Props {
  hasNextPage: boolean
  isFetchingNextPage: boolean
  onLoadMore: () => void
}

export function LoadMoreSentinel({ hasNextPage, isFetchingNextPage, onLoadMore }: Props) {
  const ref = useInfiniteScroll<HTMLDivElement>({
    enabled: hasNextPage && !isFetchingNextPage,
    onLoadMore
  })

  if (!hasNextPage && !isFetchingNextPage) return null

  return (
    <div ref={ref} className="py-6 text-center text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
      {isFetchingNextPage ? 'Loading more recipes...' : <span aria-hidden="true">&nbsp;</span>}
    </div>
  )
}
