import { memo } from 'react'
import { GlobeAltIcon, HomeIcon, LockClosedIcon } from '@heroicons/react/24/outline'
import type { Recipe } from '../services/api'

export interface RecipePrivacyIconProps {
  recipe: Pick<Recipe, 'isPublic' | 'householdId'>
  className?: string
}

export const RecipePrivacyIcon = memo(function RecipePrivacyIcon({ recipe, className }: RecipePrivacyIconProps) {
  if (recipe.isPublic) return <GlobeAltIcon className={className} title="Public recipe" />
  if (recipe.householdId) return <HomeIcon className={className} title="Household recipe" />
  return <LockClosedIcon className={className} title="Private recipe" />
})
