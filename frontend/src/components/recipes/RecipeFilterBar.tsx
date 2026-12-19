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
import { FIELD, FIELD_H } from '../ui/fieldStyles'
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
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" aria-hidden="true" />
        <input
          type="search"
          placeholder={CONTENT.recipes.searchPlaceholder}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className={`${FIELD} ${FIELD_H} pl-9`}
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
        <TagIcon aria-hidden="true" />
        <span className="hidden sm:inline">Tags</span>
        {selectedTagCount > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-600 px-1.5 text-[0.6875rem] font-semibold tabular-nums text-white dark:bg-accent-500 dark:text-stone-950">
            {selectedTagCount}
          </span>
        )}
      </ToggleButton>

      {showMineToggle && (
        <ToggleButton active={onlyMine} onClick={onToggleOnlyMine} title="Created by me" aria-label="Created by me">
          <UserIcon aria-hidden="true" />
          <span className="hidden sm:inline">Created by me</span>
        </ToggleButton>
      )}

      <div className="ml-auto flex items-center gap-2">
        <div className="relative">
          <select
            aria-label="Sort recipes"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as RecipeSortBy)}
            className={`${FIELD} ${FIELD_H} appearance-none pr-8 font-medium`}
          >
            <option value="recent">Newest</option>
            <option value="name">Name (A–Z)</option>
            <option value="time">Quickest</option>
            <option value="servings">Servings</option>
          </select>
          <ArrowsUpDownIcon className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        </div>

        <div className="flex gap-0.5 rounded-lg bg-surface p-0.5 ring-1 ring-inset ring-stone-300 dark:ring-stone-700">
          <ToggleButton
            variant="segment"
            active={viewMode === 'grid'}
            onClick={() => onViewModeChange('grid')}
            aria-label="Grid view"
          >
            <Squares2X2Icon aria-hidden="true" />
          </ToggleButton>
          <ToggleButton
            variant="segment"
            active={viewMode === 'list'}
            onClick={() => onViewModeChange('list')}
            aria-label="List view"
          >
            <Bars3BottomLeftIcon aria-hidden="true" />
          </ToggleButton>
        </div>
      </div>
    </div>
  )
}
