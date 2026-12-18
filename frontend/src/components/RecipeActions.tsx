import { memo } from 'react'
import { DocumentDuplicateIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import type { Recipe } from '../services/api'
import { OverlayIconButton } from './OverlayIconButton'

export interface RecipeActionsProps {
  recipe: Recipe
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onCopy: (id: string) => void
}

export const RecipeActions = memo(function RecipeActions({ recipe, onEdit, onDelete, onCopy }: RecipeActionsProps) {
  const { id } = recipe
  if (!recipe.canEdit) {
    return (
      <div className="flex items-center gap-2">
        <OverlayIconButton icon={DocumentDuplicateIcon} label="Copy to my recipes" onClick={() => onCopy(id)} />
      </div>
    )
  }
  return (
    <div className="flex items-center gap-2">
      <OverlayIconButton icon={DocumentDuplicateIcon} label="Duplicate recipe" onClick={() => onCopy(id)} />
      <OverlayIconButton icon={PencilIcon} label="Edit recipe" onClick={() => onEdit(id)} />
      <OverlayIconButton icon={TrashIcon} label="Delete recipe" onClick={() => onDelete(id)} />
    </div>
  )
})
