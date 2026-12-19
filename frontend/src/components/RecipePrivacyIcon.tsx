import { memo } from 'react'
import { GlobeAltIcon, HomeIcon, LockClosedIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import type { Recipe } from '../services/api'

export interface RecipePrivacyIconProps {
  recipe: Pick<Recipe, 'visibility' | 'householdId'>
  className?: string
}

export const RecipePrivacyIcon = memo(function RecipePrivacyIcon({ recipe, className }: RecipePrivacyIconProps) {
  if (recipe.visibility === 'public') return <GlobeAltIcon className={className} title="Public recipe" />
  if (recipe.visibility === 'friends') return <UserGroupIcon className={className} title="Friends recipe" />
  if (recipe.householdId) return <HomeIcon className={className} title="Private recipe" />
  return <LockClosedIcon className={className} title="Private recipe" />
})
