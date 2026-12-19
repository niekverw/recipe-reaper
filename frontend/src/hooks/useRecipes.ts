import { useMemo } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { apiService, Recipe, RecipeSortBy } from '../services/api'
import { queryKeys, RecipeScope } from '../query/keys'
import { useDebouncedValue } from './useDebouncedValue'

export type { RecipeScope }

export const RECIPES_PAGE_SIZE = 24
export const SEARCH_DEBOUNCE_MS = 300

/** Next offset to request, or undefined when everything has been loaded. */
export function getNextOffset(
  lastPage: { recipes: unknown[]; total: number },
  allPages: { recipes: unknown[] }[]
): number | undefined {
  if (lastPage.recipes.length === 0) return undefined
  const loaded = allPages.reduce((n, p) => n + p.recipes.length, 0)
  return loaded < lastPage.total ? loaded : undefined
}

export interface UseRecipesParams {
  scope: RecipeScope
  search: string
  tags: string[]
  sortBy: RecipeSortBy
  mine: boolean
}

export interface UseRecipesResult {
  recipes: Recipe[]
  total: number
  /** True only while there is no data at all yet (not on filter changes). */
  isLoading: boolean
  isFetchingNextPage: boolean
  hasNextPage: boolean
  /** The last fetchNextPage failed. */
  isFetchNextPageError: boolean
  fetchNextPage: () => void
  error: string | null
  refetch: () => void
}

/** Server-side filtered, paged recipe summaries (infinite query). */
export function useRecipes(params: UseRecipesParams): UseRecipesResult {
  const search = useDebouncedValue(params.search.trim(), SEARCH_DEBOUNCE_MS)
  const { scope, tags, sortBy, mine } = params

  const query = useInfiniteQuery({
    queryKey: queryKeys.recipeList({ scope, search, tags, sortBy, mine }),
    queryFn: ({ pageParam }) =>
      apiService.getRecipesPage({
        scope, search, tags, sortBy, mine,
        fields: 'summary', limit: RECIPES_PAGE_SIZE, offset: pageParam
      }),
    initialPageParam: 0,
    getNextPageParam: getNextOffset,
    // Keep the old list on screen while filters change, but not across tabs
    placeholderData: (previous, previousQuery) =>
      (previousQuery?.queryKey[2] as { scope?: RecipeScope } | undefined)?.scope === scope ? previous : undefined
  })

  const { data, fetchNextPage, refetch } = query
  // offset paging can return the same recipe twice when items shift between page fetches
  const recipes = useMemo(() => {
    const seen = new Set<string>()
    return (data?.pages.flatMap(p => p.recipes) ?? []).filter(r => !seen.has(r.id) && !!seen.add(r.id))
  }, [data])
  const total = data?.pages[data.pages.length - 1]?.total ?? 0

  return {
    recipes,
    total,
    isLoading: query.isLoading,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
    fetchNextPage: () => { void fetchNextPage() },
    error: query.error ? (query.error instanceof Error ? query.error.message : 'Failed to load recipes') : null,
    refetch: () => { void refetch() }
  }
}

/** Loads all known tags; cached per scope. */
export function useAvailableTags(scope: RecipeScope): string[] {
  const { data } = useQuery({
    queryKey: queryKeys.tags(scope),
    queryFn: () => apiService.getAllTags(scope)
  })
  return data ?? []
}
