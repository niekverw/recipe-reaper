import { Link } from 'react-router-dom'
import { BookOpenIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { buttonClass } from '../ui/Button'

interface RecipesEmptyStateProps {
  /** Search, tags or "created by me" are narrowing the list. */
  filtersActive: boolean
  isPublicScope: boolean
  canAdd: boolean
  onClearFilters: () => void
}

const primary = buttonClass({ variant: 'primary' })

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
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-stone-900/[0.04] dark:bg-white/[0.06]">
          <Icon className="h-6 w-6 text-stone-400" aria-hidden="true" />
        </div>
        <h3 className="mb-1.5 font-serif text-heading font-semibold text-stone-900 dark:text-stone-50">{title}</h3>
        <p className="mb-5 text-sm text-stone-600 dark:text-stone-400">{message}</p>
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
