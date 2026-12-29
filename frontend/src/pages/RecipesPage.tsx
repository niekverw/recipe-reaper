import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { apiService } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import type { User } from '../types/user'
import { getRandomLoadingHumor, getRandomGeneralHumor } from '../utils/humor'
import { useRecipes, useAvailableTags } from '../hooks/useRecipes'
import { useSaveRecipe } from '../hooks/useSaveRecipe'
import { useFriends } from '../hooks/useFriends'
import { useRecipeFilters } from '../hooks/useRecipeFilters'
import AlertBanner from '../components/AlertBanner'
import { Button } from '../components/ui/Button'
import { ScopeTabs, type RecipeTab } from '../components/recipes/ScopeTabs'
import { RecipeCountBadge } from '../components/recipes/RecipeCountBadge'
import { RecipeFilterBar, TAG_PANEL_ID } from '../components/recipes/RecipeFilterBar'
import { ActiveTagChips } from '../components/recipes/ActiveTagChips'
import { TagFilterPanel } from '../components/recipes/TagFilterPanel'
import { RecipeGrid } from '../components/recipes/RecipeGrid'
import { RecipesEmptyState } from '../components/recipes/RecipesEmptyState'
import { RecipesLoading } from '../components/recipes/RecipesLoading'
import { LoadMoreSentinel } from '../components/recipes/LoadMoreSentinel'
import { queryKeys } from '../query/keys'
import { useConfirm } from '../components/ui/ConfirmDialog'
import { useToast } from '../components/ui/Toast'
import { useSavedRecipes } from '../hooks/useSavedRecipes'
import { useOptionalOffline } from '../contexts/OfflineContext'

/** Offer the saved recipes when loading takes longer than this. */
const SLOW_LOAD_MS = 3_000

function getPageTitle(scope: RecipeTab, user: User | null) {
  if (!user) return 'Public Recipes'

  switch (scope) {
    case 'public':
      return 'Browse Public Recipes'
    case 'friends':
      return "Friends' Recipes"
    default:
      return 'Recipes'
  }
}

function RecipesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const { data: friendData } = useFriends(!!user)
  const hasFriends = (friendData?.friends.length ?? 0) > 0
  // The household is always the starting tab; anything unknown (including the old `all`) falls back to it
  const rawScope = searchParams.get('scope')
  const scope: RecipeTab = !user ? 'public' : rawScope === 'friends' || rawScope === 'public' ? rawScope : 'my'

  // Picked once per mount so re-renders don't reshuffle the copy
  const [loadingHumor] = useState(() => getRandomLoadingHumor())
  const [generalHumor] = useState(() => getRandomGeneralHumor())

  const queryClient = useQueryClient()
  const isOnline = useOptionalOffline()?.isOnline ?? true
  const filters = useRecipeFilters()
  const { searchQuery, selectedTags, sortBy, onlyMine, addTag } = filters
  const {
    recipes, total, isLoading, isFetchingNextPage, hasNextPage, isFetchNextPageError, fetchNextPage,
    error: loadError, refetch
  } = useRecipes({ scope, search: searchQuery, tags: selectedTags, sortBy, mine: onlyMine && scope === 'my' })
  const serverTags = useAvailableTags(scope)

  const [isSlow, setIsSlow] = useState(false)
  useEffect(() => {
    if (!isLoading) { setIsSlow(false); return }
    const timer = setTimeout(() => setIsSlow(true), SLOW_LOAD_MS)
    return () => clearTimeout(timer)
  }, [isLoading])
  const slow = isSlow && isLoading

  // Nothing from the server (offline, failed or slow): the same page, with the recipes saved on this device.
  // Offline the first tab always uses them: a list loaded before can't be searched or scrolled further.
  const showSaved = !!user && ((!isOnline && scope === 'my') ||
    (recipes.length === 0 && (!isOnline || slow || (!!loadError && !isLoading))))
  const saved = useSavedRecipes(user, showSaved, {
    scope, search: searchQuery, tags: selectedTags, sortBy, mine: onlyMine && scope === 'my'
  })
  const savedRecipes = showSaved && !(saved.nothingSaved && recipes.length > 0) ? saved.recipes : null
  const availableTags = showSaved && serverTags.length === 0 ? saved.tags : serverTags

  const [dismissedLoadError, setDismissedLoadError] = useState<string | null>(null)
  const error = loadError && loadError !== dismissedLoadError ? loadError : null

  const handleEdit = useCallback((id: string) => {
    navigate(`/recipe/${id}/edit`)
  }, [navigate])

  const recipesRef = useRef(recipes)
  recipesRef.current = recipes

  const confirm = useConfirm()
  const { toast } = useToast()
  // Latest-value refs keep handleDelete referentially stable for memoized cards
  const confirmRef = useRef(confirm)
  confirmRef.current = confirm
  const toastRef = useRef(toast)
  toastRef.current = toast

  const handleDelete = useCallback(async (id: string) => {
    const name = recipesRef.current.find(r => r.id === id)?.name
    const ok = await confirmRef.current({
      title: 'Delete recipe?',
      description: name ? `"${name}" will be permanently deleted. This cannot be undone.` : 'This cannot be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
    })
    if (!ok) return
    try {
      await apiService.deleteRecipe(id)
      await queryClient.invalidateQueries({ queryKey: queryKeys.recipes })
      toastRef.current({ variant: 'success', message: 'Recipe deleted' })
    } catch (err) {
      toastRef.current({ variant: 'error', message: err instanceof Error ? err.message : 'Failed to delete recipe' })
      console.error('Failed to delete recipe:', err)
    }
  }, [queryClient])

  const save = useSaveRecipe()

  const handleDismissError = useCallback(() => {
    setDismissedLoadError(loadError)
  }, [loadError])
  const handleRetry = useCallback(() => {
    setDismissedLoadError(null)
    refetch()
  }, [refetch])
  // Search and tags stay when switching tabs
  const handleSelectScope = useCallback(
    (next: RecipeTab) => setSearchParams(prev => {
      const params = new URLSearchParams(prev)
      params.set('scope', next)
      return params
    }),
    [setSearchParams]
  )

  return (
    <div className="px-4 pt-5 pb-8 sm:pt-8 max-w-7xl mx-auto">
      <div className="space-y-5 sm:space-y-6">
        <div className="flex flex-col gap-4">
          <h1 className="sr-only">{getPageTitle(scope, user)}</h1>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {user ? (
              <ScopeTabs scope={scope} count={savedRecipes ? savedRecipes.length : total} showFriends={hasFriends} onSelect={handleSelectScope} />
            ) : (
              <RecipeCountBadge count={total} />
            )}
          </div>

          <div>
            <RecipeFilterBar
              searchQuery={filters.searchQuery}
              onSearchChange={filters.setSearchQuery}
              showTagFilter={filters.showTagFilter}
              onToggleTagFilter={filters.toggleTagFilter}
              selectedTagCount={selectedTags.length}
              showMineToggle={scope === 'my' && !!user}
              onlyMine={onlyMine}
              onToggleOnlyMine={filters.toggleOnlyMine}
              sortBy={sortBy}
              onSortChange={filters.setSortBy}
              viewMode={filters.viewMode}
              onViewModeChange={filters.setViewMode}
            />
            <ActiveTagChips tags={selectedTags} onRemove={filters.removeTag} onClear={filters.clearTags} />
            {filters.showTagFilter && (
              <TagFilterPanel id={TAG_PANEL_ID} availableTags={availableTags} selectedTags={selectedTags} onAdd={addTag} />
            )}
          </div>
        </div>

        {/* The offline bar on top already says why there is no fresh data */}
        {error && isOnline && (
          <AlertBanner
            variant="error"
            description={error}
            onDismiss={handleDismissError}
            actions={(
              <Button variant="secondary" size="sm" onClick={handleRetry}>
                Try again
              </Button>
            )}
          />
        )}

        {savedRecipes && (
          <>
            {isOnline && (
              <p className="text-sm text-stone-600 dark:text-stone-400">Showing the recipes saved on this device.</p>
            )}
            {savedRecipes.length > 0 ? (
              <RecipeGrid
                recipes={savedRecipes}
                viewMode={filters.viewMode}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onCopy={save}
                onTagClick={addTag}
              />
            ) : (
              <p className="py-12 text-center text-sm text-stone-500 dark:text-stone-400">
                {saved.nothingSaved ? 'Nothing saved on this device yet.' : 'No saved recipes match.'}
              </p>
            )}
          </>
        )}

        {savedRecipes || ((!isOnline || (loadError && !isLoading)) && recipes.length === 0) ? null : isLoading ? (
          <RecipesLoading humor={loadingHumor} viewMode={filters.viewMode} />
        ) : recipes.length === 0 ? (
          <RecipesEmptyState
            scope={scope}
            canAdd={!!user}
            hasFriends={hasFriends}
            filtersActive={searchQuery.trim() !== '' || selectedTags.length > 0 || (onlyMine && scope === 'my')}
            onClearFilters={filters.clearAll}
            onSelectScope={handleSelectScope}
          />
        ) : (
          <>
          <RecipeGrid
            recipes={recipes}
            viewMode={filters.viewMode}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onCopy={user ? save : undefined}
            onTagClick={addTag}
          />
          <LoadMoreSentinel
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            isError={isFetchNextPageError}
            total={total}
            onLoadMore={fetchNextPage}
          />
          </>
        )}
      </div>

      <footer className="mt-12 border-t border-stone-200 pt-6 text-center dark:border-stone-800">
        <p className="text-sm text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>{generalHumor}</span>
          <span aria-hidden="true">•</span>
          <Link
            to="/about"
            className="font-medium text-accent-700 underline decoration-accent-300 underline-offset-4 hover:decoration-accent-600 dark:text-accent-300 dark:decoration-accent-700 dark:hover:decoration-accent-400"
          >
            About Recipe Reaper & Bookmarklet
          </Link>
          <a
            href="https://github.com/niekverw/Recipe-Reaper"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Source code on GitHub"
            title="Source code on GitHub"
            className="ml-1 text-stone-400 transition-colors hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-200"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
            </svg>
          </a>
        </p>
      </footer>
    </div>
  )
}

export default RecipesPage
