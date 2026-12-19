import { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { apiService } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import type { User } from '../types/user'
import { getRandomLoadingHumor, getRandomGeneralHumor } from '../utils/humor'
import { toRecipeDraft } from '../utils/recipeDraft'
import { useRecipes, useAvailableTags, RecipeScope } from '../hooks/useRecipes'
import { useRecipeFilters } from '../hooks/useRecipeFilters'
import AlertBanner from '../components/AlertBanner'
import { ScopeTabs } from '../components/recipes/ScopeTabs'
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
import { RecentlyViewed } from '../components/recipes/RecentlyViewed'
import { useOptionalOffline } from '../contexts/OfflineContext'

function getPageTitle(scope: RecipeScope, user: User | null) {
  if (!user) return 'Public Recipes'

  switch (scope) {
    case 'public':
      return 'Browse Public Recipes'
    case 'all':
      return 'All Recipes'
    default:
      return 'Recipes'
  }
}

function RecipesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, household } = useAuth()
  const scope = (searchParams.get('scope') as RecipeScope | null) || (user ? 'my' : 'public')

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
  } = useRecipes({ scope, search: searchQuery, tags: selectedTags, sortBy, mine: onlyMine && !!user })
  const availableTags = useAvailableTags(scope)

  // Errors from actions (delete/copy); load errors come from the query
  const [actionError, setActionError] = useState<string | null>(null)
  const [dismissedLoadError, setDismissedLoadError] = useState<string | null>(null)
  const error = actionError ?? (loadError && loadError !== dismissedLoadError ? loadError : null)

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

  const handleCopy = useCallback(async (id: string) => {
    try {
      const original = recipesRef.current.find(r => r.id === id)
      if (!original) return

      if (original.isPublic && original.userId !== user?.id) {
        // Public recipes of others are copied server-side
        const copied = await apiService.copyRecipe(id, { householdId: household?.id })
        await queryClient.invalidateQueries({ queryKey: queryKeys.recipes })
        navigate(scope === 'public' ? '/?scope=my' : `/recipe/${copied.id}/edit`)
      } else {
        // List items are summaries; fetch the full recipe before copying into the form
        const full = await apiService.getRecipe(id)
        navigate('/add-recipe', { state: { copiedRecipe: toRecipeDraft(full) } })
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to copy recipe')
      console.error('Failed to copy recipe:', err)
    }
  }, [navigate, queryClient, user?.id, household?.id, scope])

  const handleDismissError = useCallback(() => {
    setActionError(null)
    setDismissedLoadError(loadError)
  }, [loadError])
  const handleRetry = useCallback(() => {
    setActionError(null)
    setDismissedLoadError(null)
    refetch()
  }, [refetch])
  const handleSelectScope = useCallback(
    (next: 'my' | 'public') => setSearchParams({ scope: next }),
    [setSearchParams]
  )

  return (
    <div className="px-4 py-6 max-w-7xl mx-auto">
      <div className="space-y-6">
        <div className="flex flex-col gap-4">
          <h1 className="sr-only">{getPageTitle(scope, user)}</h1>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {user ? (
              <ScopeTabs scope={scope} count={total} onSelect={handleSelectScope} />
            ) : (
              <RecipeCountBadge count={total} />
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-700 dark:bg-gray-900/40">
            <RecipeFilterBar
              searchQuery={filters.searchQuery}
              onSearchChange={filters.setSearchQuery}
              showTagFilter={filters.showTagFilter}
              onToggleTagFilter={filters.toggleTagFilter}
              selectedTagCount={selectedTags.length}
              showMineToggle={!!user}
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

        {error && (
          <AlertBanner
            variant="error"
            description={error}
            onDismiss={handleDismissError}
            actions={(
              <button
                type="button"
                onClick={handleRetry}
                className="font-medium text-red-700 underline underline-offset-2 hover:text-red-900 dark:text-red-300 dark:hover:text-red-100"
              >
                Try again
              </button>
            )}
          />
        )}

        {(!isOnline || (loadError && !isLoading && recipes.length === 0)) && (
          <RecentlyViewed userId={user?.id} reason={isOnline ? 'error' : 'offline'} />
        )}

        {!isOnline && recipes.length === 0 ? null : isLoading ? (
          <RecipesLoading humor={loadingHumor} viewMode={filters.viewMode} />
        ) : recipes.length === 0 ? (
          <RecipesEmptyState
            filtersActive={searchQuery.trim() !== '' || selectedTags.length > 0 || onlyMine}
            isPublicScope={scope === 'public' || !user}
            canAdd={!!user}
            onClearFilters={filters.clearAll}
          />
        ) : (
          <>
          <RecipeGrid
            recipes={recipes}
            viewMode={filters.viewMode}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onCopy={handleCopy}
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

      <footer className="text-center mt-8">
        <p className="text-sm text-gray-500 dark:text-gray-400 italic flex flex-wrap items-center justify-center gap-2">
          <span>{generalHumor}</span>
          <span aria-hidden="true">•</span>
          <Link
            to="/about"
            className="font-medium text-violet-600 hover:text-violet-800 dark:text-violet-300 dark:hover:text-violet-100 not-italic"
          >
            About Recipe Reaper & Bookmarklet
          </Link>
        </p>
      </footer>
    </div>
  )
}

export default RecipesPage
