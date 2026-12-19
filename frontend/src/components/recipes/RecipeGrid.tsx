import { memo } from 'react'
import type { Recipe } from '../../services/api'
import { RecipeCard } from '../RecipeCard'
import type { ViewMode } from '../../hooks/useRecipeFilters'

const PRIORITIZED_IMAGE_COUNT = 6

interface RecipeGridProps {
  recipes: Recipe[]
  viewMode: ViewMode
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onCopy?: (recipe: Recipe) => void
  onTagClick?: (tag: string) => void
}

export const RecipeGrid = memo(function RecipeGrid({
  recipes, viewMode, onEdit, onDelete, onCopy, onTagClick
}: RecipeGridProps) {
  return (
    <div
      className={
        viewMode === 'grid'
          ? 'grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-3 md:gap-4'
          : 'space-y-2 sm:space-y-3'
      }
    >
      {recipes.map((recipe, index) => (
        <RecipeCard
          key={recipe.id}
          recipe={recipe}
          layout={viewMode}
          onEdit={onEdit}
          onDelete={onDelete}
          onCopy={onCopy}
          onTagClick={onTagClick}
          prioritize={index < PRIORITIZED_IMAGE_COUNT}
        />
      ))}
    </div>
  )
})
