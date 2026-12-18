import { Link } from 'react-router-dom'
import { BookOpenIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'

interface RecipesEmptyStateProps {
  /** Search, tags or "created by me" are narrowing the list. */
  filtersActive: boolean
  isPublicScope: boolean
  canAdd: boolean
  onClearFilters: () => void
}

const primary =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2'

export function RecipesEmptyState({ filtersActive, isPublicScope, canAdd, onClearFilters }: RecipesEmptyStateProps) {
  const Icon = filtersActive ? MagnifyingGlassIcon : BookOpenIcon
  let title = 'No recipes yet'
  let message = 'Add your first recipe to get started.'
  if (filtersActive) {
    title = 'No matches'
    message = 'No recipes match your search or filters. Try something broader.'
  } else if (isPublicScope || !canAdd) {
    message = 'There are no public recipes to show right now. Check back later.'
  }

  return (
    <div className="py-12 text-center">
      <div className="mx-auto max-w-sm">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
          <Icon className="h-8 w-8 text-gray-400" aria-hidden="true" />
        </div>
        <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-white">{title}</h3>
        <p className="mb-5 text-sm text-gray-600 dark:text-gray-400">{message}</p>
        {filtersActive ? (
          <button type="button" onClick={onClearFilters} className={primary}>
            Clear filters
          </button>
        ) : (
          canAdd && !isPublicScope && (
            <Link to="/add-recipe" className={primary}>
              Add recipe
            </Link>
          )
        )}
      </div>
    </div>
  )
}
