import { memo } from 'react'
import { ClockIcon, UsersIcon } from '@heroicons/react/24/outline'
import type { Recipe } from '../services/api'
import { formatDateShort } from '../utils/formatDate'
import { RecipePrivacyIcon } from './RecipePrivacyIcon'

export interface RecipeMetaProps {
  recipe: Recipe
  variant: 'overlay' | 'inline' | 'compact'
}

export const RecipeMeta = memo(function RecipeMeta({ recipe, variant }: RecipeMetaProps) {
  const date = formatDateShort(recipe.createdAt)
  const minutes = `${recipe.totalTimeMinutes || recipe.prepTimeMinutes}m`

  if (variant === 'overlay') {
    const chip = 'inline-flex items-center gap-1 px-1.5 py-0.5 sm:px-2 sm:py-1 bg-black/60 ring-1 ring-white/20 text-white text-xs rounded-full'
    return (
      <div className="flex items-center gap-2">
        <span className={chip}>{date}</span>
        <span className={chip}>
          <ClockIcon className="w-3 h-3" />
          {minutes}
        </span>
        <span className={chip}>
          <UsersIcon className="w-3 h-3" />
          {recipe.servings}
        </span>
      </div>
    )
  }

  if (variant === 'compact') {
    return (
      <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        <RecipePrivacyIcon recipe={recipe} className="h-3.5 w-3.5" />
        <span className="inline-flex items-center gap-1">
          <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {minutes}
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1">
          <UsersIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {recipe.servings}
        </span>
      </div>
    )
  }

  const item = 'flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400'
  return (
    <div className="flex items-center gap-2 sm:gap-3 mb-1">
      <div className={item}>
        <RecipePrivacyIcon recipe={recipe} className="w-3 h-3" />
        <span>{date}</span>
      </div>
      <div className={item}>
        <ClockIcon className="w-3 h-3" />
        <span>{minutes}</span>
      </div>
      <div className={item}>
        <UsersIcon className="w-3 h-3" />
        <span>{recipe.servings}</span>
      </div>
    </div>
  )
})
