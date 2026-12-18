import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { RecipeSortBy } from '../services/api'

export type ViewMode = 'grid' | 'list'

/**
 * Filter/sort/view state for the recipes page.
 * Selected tags live in the URL (repeated `tag` params) as the single source of truth;
 * other URL params (e.g. `scope`) are preserved when tags change.
 */
export function useRecipeFilters() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<RecipeSortBy>('recent')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const [onlyMine, setOnlyMine] = useState(false)
  // Links like /?tag=x open the tag panel on arrival
  const [showTagFilter, setShowTagFilter] = useState(() => searchParams.has('tag'))

  const deferredQuery = useDeferredValue(searchQuery)

  const tagKey = searchParams.getAll('tag').join('\u0000')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selectedTags = useMemo(() => searchParams.getAll('tag'), [tagKey])

  const writeTags = useCallback((update: (tags: string[]) => string[]) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      const tags = update(prev.getAll('tag'))
      next.delete('tag')
      tags.forEach(t => next.append('tag', t))
      return next
    }, { replace: true })
  }, [setSearchParams])

  const addTag = useCallback((tag: string) => {
    writeTags(tags => (tags.includes(tag) ? tags : [...tags, tag]))
  }, [writeTags])

  const removeTag = useCallback((tag: string) => {
    writeTags(tags => tags.filter(t => t !== tag))
  }, [writeTags])

  const clearTags = useCallback(() => writeTags(() => []), [writeTags])

  const toggleTagFilter = useCallback(() => setShowTagFilter(v => !v), [])
  const clearAll = useCallback(() => {
    setSearchQuery('')
    setOnlyMine(false)
    writeTags(() => [])
  }, [writeTags])
  const toggleOnlyMine = useCallback(() => setOnlyMine(v => !v), [])

  return {
    searchQuery,
    deferredQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    viewMode,
    setViewMode,
    onlyMine,
    toggleOnlyMine,
    showTagFilter,
    toggleTagFilter,
    selectedTags,
    addTag,
    removeTag,
    clearTags,
    clearAll
  }
}
