import {
  MagnifyingGlassIcon,
  ArrowsUpDownIcon,
  Bars3BottomLeftIcon,
  Squares2X2Icon,
  TagIcon,
  UserIcon
} from '@heroicons/react/24/outline'
import { CONTENT } from '../../constants/content'
import { ToggleButton } from '../ui/ToggleButton'
import type { RecipeSortBy } from '../../services/api'
import type { ViewMode } from '../../hooks/useRecipeFilters'

export const TAG_PANEL_ID = 'recipe-tag-panel'

interface RecipeFilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  showTagFilter: boolean
  onToggleTagFilter: () => void
  selectedTagCount: number
  showMineToggle: boolean
  onlyMine: boolean
  onToggleOnlyMine: () => void
  sortBy: RecipeSortBy
  onSortChange: (sortBy: RecipeSortBy) => void
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
}

export function RecipeFilterBar(props: RecipeFilterBarProps) {
  const {
    searchQuery, onSearchChange, showTagFilter, onToggleTagFilter, selectedTagCount,
    showMineToggle, onlyMine, onToggleOnlyMine, sortBy, onSortChange, viewMode, onViewModeChange
  } = props

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative flex-grow basis-full min-w-[220px] sm:basis-72">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          placeholder={CONTENT.recipes.searchPlaceholder}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-10 pr-3 text-sm text-gray-900 placeholder-gray-500 transition-colors focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-400"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck="false"
        />
      </div>

      <ToggleButton
        active={showTagFilter}
        onClick={onToggleTagFilter}
        aria-label="Tags"
        aria-expanded={showTagFilter}
        aria-controls={TAG_PANEL_ID}
      >
        <TagIcon className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Tags</span>
        {selectedTagCount > 0 && (
          <span className="inline-flex min-w-[1.75rem] justify-center rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-900/30 dark:text-blue-200">
            {selectedTagCount}
          </span>
        )}
      </ToggleButton>

      {showMineToggle && (
        <ToggleButton active={onlyMine} onClick={onToggleOnlyMine} title="Created by me" aria-label="Created by me">
          <UserIcon className="h-4 w-4" />
          <span className="hidden sm:inline">Created by me</span>
        </ToggleButton>
      )}

      <div className="ml-auto flex items-center gap-2">
        <div className="relative">
          <select
            aria-label="Sort recipes"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as RecipeSortBy)}
            className="appearance-none rounded-lg border border-gray-200 bg-white px-3 py-2 pr-8 text-sm text-gray-900 transition-colors focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          >
            <option value="recent">Newest</option>
            <option value="name">Name (A–Z)</option>
            <option value="time">Quickest</option>
            <option value="servings">Servings</option>
          </select>
          <ArrowsUpDownIcon className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        </div>

        <div className="flex overflow-hidden rounded-lg border border-gray-200 dark:border-gray-600">
          <ToggleButton
            variant="segment"
            active={viewMode === 'grid'}
            onClick={() => onViewModeChange('grid')}
            aria-label="Grid view"
          >
            <Squares2X2Icon className="h-4 w-4" />
          </ToggleButton>
          <ToggleButton
            variant="segment"
            active={viewMode === 'list'}
            onClick={() => onViewModeChange('list')}
            className="border-l border-gray-200 dark:border-gray-600"
            aria-label="List view"
          >
            <Bars3BottomLeftIcon className="h-4 w-4" />
          </ToggleButton>
        </div>
      </div>
    </div>
  )
}
