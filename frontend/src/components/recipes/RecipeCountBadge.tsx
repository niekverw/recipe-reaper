import { CONTENT } from '../../constants/content'

export function RecipeCountBadge({ count }: { count: number }) {
  return (
    <span className="text-sm tabular-nums text-stone-500 dark:text-stone-400">
      {count} {CONTENT.recipes.recipesLabel}
    </span>
  )
}
