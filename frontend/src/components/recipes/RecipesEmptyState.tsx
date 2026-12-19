import { Link } from 'react-router-dom'
import { BookOpenIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { buttonClass } from '../ui/Button'
import type { RecipeTab } from './ScopeTabs'

interface RecipesEmptyStateProps {
  scope: RecipeTab
  /** Signed in; signed-out visitors only see public recipes and cannot add any. */
  canAdd: boolean
  hasFriends: boolean
  /** Search, tags or "created by me" are narrowing the list. */
  filtersActive: boolean
  onClearFilters: () => void
  onSelectScope: (scope: RecipeTab) => void
}

const primary = buttonClass({ variant: 'primary' })
const secondary = buttonClass({ variant: 'secondary' })

export function RecipesEmptyState({ scope, canAdd, hasFriends, filtersActive, onClearFilters, onSelectScope }: RecipesEmptyStateProps) {
  const Icon = filtersActive ? MagnifyingGlassIcon : BookOpenIcon
  let title = 'No recipes yet'
  let message = 'Add your first recipe to get started.'
  if (filtersActive) {
    title = 'No matches'
    message = scope === 'my' ? 'No matches in your recipes.' : 'No recipes match your search or filters. Try something broader.'
  } else if (!canAdd) {
    message = 'There are no public recipes to show right now. Check back later.'
  } else if (scope === 'friends') {
    message = hasFriends ? "Your friends haven't shared any recipes yet." : 'Add friends to see their recipes here.'
  } else if (scope === 'public') {
    message = 'No public recipes from others yet.'
  }

  return (
    <div className="py-12 text-center">
      <div className="mx-auto max-w-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-stone-900/[0.04] dark:bg-white/[0.06]">
          <Icon className="h-6 w-6 text-stone-400" aria-hidden="true" />
        </div>
        <h3 className="mb-1.5 font-serif text-heading font-semibold text-stone-900 dark:text-stone-50">{title}</h3>
        <p className="mb-5 text-sm text-stone-600 dark:text-stone-400">{message}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {filtersActive ? (
            <>
              {scope === 'my' && hasFriends && (
                <button type="button" onClick={() => onSelectScope('friends')} className={secondary}>
                  Search friends' recipes
                </button>
              )}
              {scope === 'my' && (
                <button type="button" onClick={() => onSelectScope('public')} className={secondary}>
                  Search public recipes
                </button>
              )}
              <button type="button" onClick={onClearFilters} className={primary}>
                Clear filters
              </button>
            </>
          ) : canAdd && scope === 'my' ? (
            <Link to="/add-recipe" className={primary}>
              Add recipe
            </Link>
          ) : canAdd && scope === 'friends' && !hasFriends ? (
            <Link to="/social?tab=friends" className={primary}>
              Find friends
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  )
}
