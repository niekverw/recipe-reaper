import { memo } from 'react'
import { ClockIcon, UsersIcon } from '@heroicons/react/24/outline'
import type { Recipe } from '../services/api'
import { formatMinutes } from '../utils/formatMinutes'
import { RecipePrivacyIcon } from './RecipePrivacyIcon'
import { CHIP_ICON, IMAGE_BADGE } from './chipStyles'

export interface RecipeMetaProps {
  recipe: Recipe
  /** `text`: "Public · 45 min · 4 servings". `overlay`: time + servings badges for image corners. `compact`: icons + numbers for narrow tiles. */
  variant: 'text' | 'compact' | 'overlay'
}

function privacyLabel(r: Pick<Recipe, 'isPublic' | 'householdId'>) {
  return r.isPublic ? 'Public' : r.householdId ? 'Household' : 'Private'
}

export const RecipeMeta = memo(function RecipeMeta({ recipe, variant }: RecipeMetaProps) {
  const total = recipe.totalTimeMinutes || recipe.prepTimeMinutes
  const minutes = formatMinutes(total)
  const row = 'flex items-center text-xs leading-4 tabular-nums text-stone-500 dark:text-stone-400'
  const item = 'inline-flex items-center gap-1 whitespace-nowrap'

  if (variant === 'overlay') {
    return (
      <div className="flex items-center gap-1.5">
        <span className={IMAGE_BADGE} title="Total time">
          <ClockIcon className={CHIP_ICON} aria-hidden="true" />
          {minutes}
        </span>
        <span className={IMAGE_BADGE} title={`${recipe.servings} ${recipe.servings === 1 ? 'serving' : 'servings'}`}>
          <UsersIcon className={CHIP_ICON} aria-hidden="true" />
          {recipe.servings}
        </span>
      </div>
    )
  }

  if (variant === 'compact') {
    return (
      <div className={`${row} gap-2`}>
        <RecipePrivacyIcon recipe={recipe} className={CHIP_ICON} />
        <span className={item}>
          <ClockIcon className={CHIP_ICON} aria-hidden="true" />
          {minutes}
        </span>
        <span className={item}>
          <UsersIcon className={CHIP_ICON} aria-hidden="true" />
          {recipe.servings}
        </span>
      </div>
    )
  }

  const dot = <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
  return (
    <div className={`${row} gap-1.5 whitespace-nowrap`}>
      <span className={item}>
        <RecipePrivacyIcon recipe={recipe} className={CHIP_ICON} />
        {privacyLabel(recipe)}
      </span>
      {dot}
      <span>{formatMinutes(total, true)}</span>
      {dot}
      <span>
        {recipe.servings} {recipe.servings === 1 ? 'serving' : 'servings'}
      </span>
    </div>
  )
})
