import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Recipe } from '../services/api'
import { buildRecipeImageSources } from '../utils/recipeImages'
import ResponsiveImage from './ResponsiveImage'
import { TagList } from './TagList'
import { RecipeActions } from './RecipeActions'
import { RecipeMeta } from './RecipeMeta'
import { RecipePrivacyIcon } from './RecipePrivacyIcon'
import { IMAGE_BADGE } from './chipStyles'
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

/** Number of rendered title lines (1 or 2), tracked on resize so the description can use the spare line. */
function useTitleLines(enabled: boolean) {
  const ref = useRef<HTMLHeadingElement>(null)
  const [lines, setLines] = useState(2)
  useLayoutEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    const measure = () => setLines(el.clientHeight > 36 ? 2 : 1)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [enabled])
  return { ref, lines }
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
  const privacy = recipe.isPublic ? 'Public recipe' : recipe.householdId ? 'Household recipe' : 'Private recipe'
  const { ref: titleRef, lines: titleLines } = useTitleLines(layout === 'grid')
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
      <div className="[content-visibility:auto] [contain-intrinsic-size:auto_340px] h-full">
        <div className={`${surface} flex h-full flex-col overflow-hidden`}>
          <div className="aspect-[16/9] shrink-0 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-800 relative overflow-hidden">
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
            <div className="absolute inset-0 bg-gradient-to-b from-black/35 to-transparent to-40% opacity-0 transition-opacity motion-reduce:transition-none hidden sm:block [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:none)]:opacity-100 group-focus-within:opacity-100" aria-hidden="true" />
            <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/45 to-transparent" aria-hidden="true" />
            <div className="absolute top-2 left-2 z-10">
              <span className={`${IMAGE_BADGE} w-6 justify-center !px-0`} title={privacy}>
                <RecipePrivacyIcon recipe={recipe} className="h-3.5 w-3.5" />
                <span className="sr-only">{privacy}</span>
              </span>
            </div>
            <div className="absolute bottom-2 left-2 z-10">
              <RecipeMeta recipe={recipe} variant="overlay" />
            </div>
            <div className="absolute top-2 right-2 z-10 hidden sm:block transition-opacity motion-reduce:transition-none [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 group-focus-within:!opacity-100">
              <RecipeActions recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={onCopy} />
            </div>
            <div className="absolute top-1.5 right-1.5 z-10 sm:hidden">
              <RecipeActionsMenu recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={onCopy} className="!bg-black/65 !text-white ring-1 ring-white/15" />
            </div>
          </div>
          <div className="flex flex-1 flex-col p-3 sm:p-4">
            {/* Text block is always 5 lines of 24px: a 1-line title lends its spare line to the description, so tags align across a row. */}
            <h3 ref={titleRef} className="text-sm font-semibold leading-6 sm:text-base line-clamp-2 text-gray-900 dark:text-white">
              {titleLink}
            </h3>
            {recipe.description && (
              <p className={`hidden text-sm leading-6 text-pretty text-gray-600 dark:text-gray-400 ${titleLines === 1 ? 'sm:line-clamp-4' : 'sm:line-clamp-3'}`}>
                {recipe.description}
              </p>
            )}
            <TagList tags={recipe.tags || []} maxDisplay={2} maxDisplayMobile={1} onTagClick={onTagClick} className="mt-auto pt-3" />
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
            <h3 className="font-semibold text-xs sm:text-sm md:text-base mb-0.5 line-clamp-2 text-gray-900 dark:text-white">
              {titleLink}
            </h3>
            <p className="hidden sm:line-clamp-2 text-sm text-gray-600 dark:text-gray-400 mb-1.5">
              {recipe.description}
            </p>
            <div className="sm:hidden"><RecipeMeta recipe={recipe} variant="compact" /></div>
            <div className="hidden sm:block"><RecipeMeta recipe={recipe} variant="text" /></div>
            <TagList tags={recipe.tags || []} maxDisplay={4} maxDisplayMobile={1} onTagClick={onTagClick} className="mt-1.5" />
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
