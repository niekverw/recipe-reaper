import { CONTENT } from '../../constants/content'

export function RecipeCountBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center rounded-full bg-blue-100 px-3 py-1 text-sm font-medium text-blue-800 dark:bg-blue-900/20 dark:text-blue-400">
      {count} {CONTENT.recipes.recipesLabel}
    </span>
  )
}
