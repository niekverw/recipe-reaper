import { memo, useMemo } from 'react'
import { Link } from 'react-router-dom'
import type { Recipe } from '../services/api'
import { buildRecipeImageSources } from '../utils/recipeImages'
import ResponsiveImage from './ResponsiveImage'
import { TagList } from './TagList'
import { RecipeActions } from './RecipeActions'
import { RecipeMeta } from './RecipeMeta'
import { RecipePrivacyIcon } from './RecipePrivacyIcon'
import { RecipeActionsMenu } from './recipes/RecipeActionsMenu'

export interface RecipeCardProps {
  recipe: Recipe
  layout: 'grid' | 'list'
  prioritize?: boolean
  onTagClick: (tag: string) => void
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onCopy: (id: string) => void
}

const hideBrokenImage = (e: React.SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.display = 'none'
}

/** Recipe tile supporting grid and list layouts. */
export const RecipeCard = memo(function RecipeCard({
  recipe,
  layout,
  prioritize,
  onTagClick,
  onEdit,
  onDelete,
  onCopy,
}: RecipeCardProps) {
  const { src, imageSizes } = useMemo(() => buildRecipeImageSources(recipe), [recipe])
  const fetchPriority = prioritize ? 'high' : 'auto'

  const titleLink = (
    <Link
      to={`/recipe/${recipe.id}`}
      className="rounded-sm after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-500 focus-visible:after:ring-offset-2 dark:focus-visible:after:ring-offset-gray-900"
    >
      {recipe.name}
    </Link>
  )
  const surface =
    'relative group bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 hover:shadow-md hover:border-gray-300 dark:hover:border-gray-600 transition-[box-shadow,border-color] motion-reduce:transition-none'

  if (layout === 'grid') {
    return (
      <div className="[content-visibility:auto] [contain-intrinsic-size:auto_320px]">
        <div className={`${surface} overflow-hidden`}>
          <div className="h-24 sm:h-36 md:h-48 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-800 relative overflow-hidden">
            {src && (
              <ResponsiveImage
                src={src}
                alt=""
                imageSizes={imageSizes}
                blurDataUrl={recipe.blurDataUrl}
                context="grid"
                className="absolute inset-0 w-full h-full"
                fetchPriority={fetchPriority}
                onError={hideBrokenImage}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
            <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-10 hidden sm:block">
              <RecipeActions recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={onCopy} />
            </div>
            <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-10 hidden sm:block">
              <div className="p-1.5 rounded-full bg-black/60 ring-1 ring-white/20">
                <RecipePrivacyIcon recipe={recipe} className="w-4 h-4 text-white" />
              </div>
            </div>
            <div className="absolute bottom-2 left-2 right-2 sm:bottom-3 sm:left-3 sm:right-3 hidden sm:flex">
              <RecipeMeta recipe={recipe} variant="overlay" />
            </div>
          </div>
          <div className="p-2 sm:p-3 md:p-4">
            <h3 className="font-semibold text-sm sm:text-base md:text-lg mb-1 sm:mb-2 line-clamp-2 text-gray-900 dark:text-white">
              {titleLink}
            </h3>
            <p className="hidden sm:block text-sm text-gray-600 dark:text-gray-400 line-clamp-3 leading-relaxed mb-2">
              {recipe.description}
            </p>
            <div className="sm:hidden flex items-center justify-between -mb-1">
              <RecipeMeta recipe={recipe} variant="compact" />
              <RecipeActionsMenu recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={onCopy} className="-mr-1.5" />
            </div>
            <TagList tags={recipe.tags || []} maxDisplay={3} onTagClick={onTagClick} className="mt-2" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="[content-visibility:auto] [contain-intrinsic-size:auto_96px]">
      <div className={`${surface} p-2 sm:p-3 md:p-4`}>
        <div className="flex items-center gap-2 sm:gap-3 md:gap-4">
          <div className="w-10 h-10 sm:w-12 sm:h-12 md:w-16 md:h-16 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-800 rounded-lg flex-shrink-0 overflow-hidden">
            {src && (
              <ResponsiveImage
                src={src}
                alt=""
                imageSizes={imageSizes}
                blurDataUrl={recipe.blurDataUrl}
                context="list"
                className="w-full h-full"
                fetchPriority={fetchPriority}
                onError={hideBrokenImage}
              />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-xs sm:text-sm md:text-base mb-0.5 sm:mb-1 line-clamp-2 sm:truncate text-gray-900 dark:text-white">
              {titleLink}
            </h3>
            <p className="hidden sm:block text-sm text-gray-600 dark:text-gray-400 line-clamp-1 mb-2">
              {recipe.description}
            </p>
            <RecipeMeta recipe={recipe} variant="inline" />
            <TagList tags={recipe.tags || []} maxDisplay={4} onTagClick={onTagClick} className="mt-1" />
          </div>
          <div className="relative z-10 hidden sm:block">
            <RecipeActions recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={onCopy} />
          </div>
          <div className="sm:hidden">
            <RecipeActionsMenu recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={onCopy} />
          </div>
        </div>
      </div>
    </div>
  )
})
