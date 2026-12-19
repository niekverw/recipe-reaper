import { memo } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookmarkIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid'
import type { Recipe } from '../services/api'
import { OverlayIconButton } from './OverlayIconButton'
import { RecipeActionsMenu } from './recipes/RecipeActionsMenu'

export interface RecipeActionsProps {
  recipe: Recipe
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  /** Save (someone else's recipe) or, for your own, Duplicate in the ... menu; leave out when signed out */
  onCopy?: () => void
}

export const RecipeActions = memo(function RecipeActions({ recipe, onEdit, onDelete, onCopy }: RecipeActionsProps) {
  const navigate = useNavigate()
  const { id } = recipe
  if (!recipe.canEdit) {
    if (recipe.savedRecipeId) {
      const savedId = recipe.savedRecipeId
      return (
        <div className="flex items-center gap-2">
          <OverlayIconButton icon={BookmarkSolidIcon} label="In your recipes" onClick={() => navigate(`/recipe/${savedId}`)} />
        </div>
      )
    }
    return onCopy ? (
      <div className="flex items-center gap-2">
        <OverlayIconButton icon={BookmarkIcon} label="Save to my recipes" onClick={() => onCopy()} />
      </div>
    ) : null
  }
  return (
    <div className="flex items-center gap-2">
      <OverlayIconButton icon={PencilIcon} label="Edit recipe" onClick={() => onEdit(id)} />
      <OverlayIconButton icon={TrashIcon} label="Delete recipe" onClick={() => onDelete(id)} />
      {onCopy && (
        <RecipeActionsMenu
          recipe={recipe}
          only="duplicate"
          onEdit={onEdit}
          onDelete={onDelete}
          onCopy={() => onCopy()}
          className="!bg-stone-950/60 !text-white ring-1 ring-white/15 hover:!bg-stone-950/80"
        />
      )}
    </div>
  )
})
