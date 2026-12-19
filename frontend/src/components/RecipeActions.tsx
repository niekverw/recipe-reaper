import { memo } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookmarkIcon, DocumentDuplicateIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid'
import type { Recipe } from '../services/api'
import { OverlayIconButton } from './OverlayIconButton'

export interface RecipeActionsProps {
  recipe: Recipe
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  /** Duplicate (your own recipe) or save (someone else's); leave out when signed out */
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
      {onCopy && <OverlayIconButton icon={DocumentDuplicateIcon} label="Duplicate recipe" onClick={() => onCopy()} />}
      <OverlayIconButton icon={PencilIcon} label="Edit recipe" onClick={() => onEdit(id)} />
      <OverlayIconButton icon={TrashIcon} label="Delete recipe" onClick={() => onDelete(id)} />
    </div>
  )
})
