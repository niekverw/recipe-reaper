import { useEffect, useRef } from 'react'

interface Options {
  enabled: boolean
  onLoadMore: () => void
  rootMargin?: string
}

/** Returns a ref for a sentinel element; calls onLoadMore when it nears the viewport. */
export function useInfiniteScroll<T extends Element = HTMLDivElement>({
  enabled, onLoadMore, rootMargin = '600px'
}: Options) {
  const sentinelRef = useRef<T | null>(null)
  const callbackRef = useRef(onLoadMore)
  callbackRef.current = onLoadMore

  useEffect(() => {
    const node = sentinelRef.current
    if (!enabled || !node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) callbackRef.current()
    }, { rootMargin })
    observer.observe(node)
    return () => observer.disconnect()
  }, [enabled, rootMargin])

  return sentinelRef
}
