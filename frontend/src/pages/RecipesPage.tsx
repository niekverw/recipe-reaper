import { useMemo, useCallback, useRef, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { apiService } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import type { User } from '../types/user'
import { getRandomLoadingHumor, getRandomGeneralHumor } from '../utils/humor'
import { filterAndSortRecipes } from '../utils/recipeFilters'
import { toRecipeDraft } from '../utils/recipeDraft'
import { useRecipes, useAvailableTags, RecipeScope } from '../hooks/useRecipes'
import { useRecipeFilters } from '../hooks/useRecipeFilters'
import AlertBanner from '../components/AlertBanner'
import { ScopeTabs } from '../components/recipes/ScopeTabs'
import { RecipeCountBadge } from '../components/recipes/RecipeCountBadge'
import { RecipeFilterBar } from '../components/recipes/RecipeFilterBar'
import { ActiveTagChips } from '../components/recipes/ActiveTagChips'
import { TagFilterPanel } from '../components/recipes/TagFilterPanel'
import { RecipeGrid } from '../components/recipes/RecipeGrid'
import { RecipesEmptyState } from '../components/recipes/RecipesEmptyState'
import { RecipesLoading } from '../components/recipes/RecipesLoading'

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

  const { recipes, loading, error, setError, reload, removeRecipe } = useRecipes(scope)
  const availableTags = useAvailableTags(scope)
  const filters = useRecipeFilters()
  const { deferredQuery, selectedTags, sortBy, onlyMine, addTag } = filters

  const visibleRecipes = useMemo(() => filterAndSortRecipes(recipes, {
    query: deferredQuery,
    tags: selectedTags,
    onlyMineUserId: onlyMine ? user?.id : null,
    sortBy
  }), [recipes, deferredQuery, selectedTags, onlyMine, user?.id, sortBy])

  const handleEdit = useCallback((id: string) => {
    navigate(`/recipe/${id}/edit`)
  }, [navigate])

  const handleDelete = useCallback(async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this recipe?')) return
    try {
      await apiService.deleteRecipe(id)
      removeRecipe(id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete recipe')
      console.error('Failed to delete recipe:', err)
    }
  }, [removeRecipe, setError])

  const recipesRef = useRef(recipes)
  recipesRef.current = recipes

  const handleCopy = useCallback(async (id: string) => {
    try {
      const original = recipesRef.current.find(r => r.id === id)
      if (!original) return

      if (original.isPublic && original.userId !== user?.id) {
        // Public recipes of others are copied server-side
        const copied = await apiService.copyRecipe(id, { householdId: household?.id })
        navigate(scope === 'public' ? '/?scope=my' : `/recipe/${copied.id}/edit`)
      } else {
        // Own recipes are copied into the add-recipe form
        navigate('/add-recipe', { state: { copiedRecipe: toRecipeDraft(original) } })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to copy recipe')
      console.error('Failed to copy recipe:', err)
    }
  }, [navigate, user?.id, household?.id, scope, setError])

  const handleDismissError = useCallback(() => setError(null), [setError])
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
              <ScopeTabs scope={scope} count={visibleRecipes.length} onSelect={handleSelectScope} />
            ) : (
              <RecipeCountBadge count={visibleRecipes.length} />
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
              <TagFilterPanel availableTags={availableTags} selectedTags={selectedTags} onAdd={addTag} />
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
                onClick={reload}
                className="font-medium text-red-700 underline underline-offset-2 hover:text-red-900 dark:text-red-300 dark:hover:text-red-100"
              >
                Try again
              </button>
            )}
          />
        )}

        {loading ? (
          <RecipesLoading humor={loadingHumor} />
        ) : visibleRecipes.length === 0 ? (
          <RecipesEmptyState />
        ) : (
          <RecipeGrid
            recipes={visibleRecipes}
            viewMode={filters.viewMode}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onCopy={handleCopy}
            onTagClick={addTag}
          />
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
