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
import { visibilityLabel } from '../utils/visibility'

export interface RecipeCardProps {
  recipe: Recipe
  layout: 'grid' | 'list'
  prioritize?: boolean
  onTagClick?: (tag: string) => void
  /** Leave out onEdit (and onDelete) to show no actions on recipes you can edit (the feed) */
  onEdit?: (id: string) => void
  onDelete?: (id: string) => void
  /** Duplicate (your own recipe) or save (someone else's); leave out when signed out */
  onCopy?: (recipe: Recipe) => void
}

const noop = () => {}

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
    const measure = () => setLines(el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) * 1.5 ? 2 : 1)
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
  onEdit: onEditProp,
  onDelete: onDeleteProp,
  onCopy: onCopyProp,
}: RecipeCardProps) {
  const showActions = !recipe.canEdit || !!onEditProp
  const onEdit = onEditProp ?? noop
  const onDelete = onDeleteProp ?? noop
  const onCopy = showActions ? onCopyProp : undefined
  const { src, imageSizes } = useMemo(() => buildRecipeImageSources(recipe), [recipe])
  const privacy = `${visibilityLabel(recipe.visibility)} recipe`
  const { ref: titleRef, lines: titleLines } = useTitleLines(layout === 'grid')
  const fetchPriority = prioritize ? 'high' : 'auto'
  const copy = onCopy ? () => onCopy(recipe) : undefined
  // Friends tab: @username; feed: @username · Household
  const ownerName = recipe.ownerUsername ?? recipe.authorUsername
  const owner = ownerName && (
    <p className="mt-1.5 truncate text-xs leading-4 text-stone-500 dark:text-stone-400">
      @{ownerName}{recipe.authorHouseholdName && ` · ${recipe.authorHouseholdName}`}
    </p>
  )

  const titleLink = (
    <Link
      to={`/recipe/${recipe.id}`}
      className="rounded-sm after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent-600 focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-canvas dark:focus-visible:after:ring-accent-400"
    >
      {recipe.name}
    </Link>
  )
  const surface =
    'relative group bg-surface rounded-xl border border-stone-200/90 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 transition-[border-color] motion-reduce:transition-none'

  if (layout === 'grid') {
    return (
      <div className="[content-visibility:auto] [contain-intrinsic-size:auto_340px] h-full">
        <div className={`${surface} flex h-full flex-col overflow-hidden`}>
          <div className="aspect-[16/9] shrink-0 bg-stone-100 dark:bg-stone-800/70 relative overflow-hidden">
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
            <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/30 to-transparent" aria-hidden="true" />
            <div className="absolute top-2 left-2 z-10">
              <span className={`${IMAGE_BADGE} w-6 justify-center !px-0`} title={privacy}>
                <RecipePrivacyIcon recipe={recipe} className="h-3.5 w-3.5" />
                <span className="sr-only">{privacy}</span>
              </span>
            </div>
            <div className="absolute bottom-2 left-2 z-10">
              <RecipeMeta recipe={recipe} variant="overlay" />
            </div>
            {showActions && (
              <>
                <div className="absolute top-2 right-2 z-10 hidden sm:block transition-opacity motion-reduce:transition-none [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 group-focus-within:!opacity-100">
                  <RecipeActions recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={copy} />
                </div>
                <div className="absolute top-1.5 right-1.5 z-10 sm:hidden">
                  <RecipeActionsMenu recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={copy} className="!bg-stone-950/60 !text-white ring-1 ring-white/15" />
                </div>
              </>
            )}
          </div>
          <div className="flex flex-1 flex-col px-3 pb-3 pt-2.5 sm:px-4 sm:pb-3.5 sm:pt-3">
            {/* Title + description fill a fixed 2+3 line block: a 1-line title lends its spare line to the description, so tags align across a row. */}
            <h3 ref={titleRef} className="font-serif text-[0.9375rem] font-semibold leading-5 tracking-[-0.005em] sm:text-card line-clamp-2 text-stone-900 dark:text-stone-50">
              {titleLink}
            </h3>
            {recipe.description && (
              <p className={`hidden mt-1 text-[0.8125rem] leading-5 text-pretty text-stone-600 dark:text-stone-400 ${titleLines === 1 ? 'sm:line-clamp-4' : 'sm:line-clamp-3'}`}>
                {recipe.description}
              </p>
            )}
            {owner}
            <TagList tags={recipe.tags || []} maxDisplay={2} maxDisplayMobile={1} onTagClick={onTagClick} className="mt-auto pt-2.5" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="[content-visibility:auto] [contain-intrinsic-size:auto_96px]">
      <div className={`${surface} p-2 sm:p-3 md:p-4`}>
        <div className="flex items-center gap-2 sm:gap-3 md:gap-4">
          <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 bg-stone-100 dark:bg-stone-800/70 rounded-lg flex-shrink-0 overflow-hidden">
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
            <h3 className="font-serif font-semibold text-[0.9375rem] leading-5 sm:text-card mb-0.5 line-clamp-2 text-stone-900 dark:text-stone-50">
              {titleLink}
            </h3>
            <p className="hidden sm:line-clamp-1 text-[0.8125rem] leading-5 text-stone-600 dark:text-stone-400 mb-1">
              {recipe.description}
            </p>
            <div className="sm:hidden"><RecipeMeta recipe={recipe} variant="compact" /></div>
            <div className="hidden sm:block"><RecipeMeta recipe={recipe} variant="text" /></div>
            {owner}
            <TagList tags={recipe.tags || []} maxDisplay={4} maxDisplayMobile={1} onTagClick={onTagClick} className="mt-1.5" />
          </div>
          {showActions && (
            <>
              <div className="relative z-10 hidden sm:block">
                <RecipeActions recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={copy} />
              </div>
              <div className="sm:hidden">
                <RecipeActionsMenu recipe={recipe} onEdit={onEdit} onDelete={onDelete} onCopy={copy} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
})
