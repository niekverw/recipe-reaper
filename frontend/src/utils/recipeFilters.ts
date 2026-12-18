import type { Recipe } from '../services/api'

export type RecipeSortBy = 'name' | 'time' | 'servings' | 'recent'

export interface RecipeFilterOptions {
  query: string
  tags: string[]
  /** When set, only recipes owned by this user id are kept. */
  onlyMineUserId?: string | null
  sortBy: RecipeSortBy
}

/** Filters (text, any-of tags, ownership) then sorts. Does not mutate the input. */
export function filterAndSortRecipes(recipes: Recipe[], options: RecipeFilterOptions): Recipe[] {
  const { tags, sortBy, onlyMineUserId } = options
  const query = options.query.toLowerCase()

  const filtered = recipes.filter(recipe => {
    const matchesSearch = !query ||
      recipe.name.toLowerCase().includes(query) ||
      recipe.description.toLowerCase().includes(query)
    // OR logic: recipe must have at least one of the selected tags
    const matchesTags = tags.length === 0 || tags.some(tag => recipe.tags?.includes(tag))
    const matchesMine = !onlyMineUserId || recipe.userId === onlyMineUserId
    return matchesSearch && matchesTags && matchesMine
  })

  // Precompute timestamps once instead of constructing Dates per comparison
  const createdAtMs = sortBy === 'recent'
    ? new Map(filtered.map(r => [r.id, new Date(r.createdAt).getTime()]))
    : null

  return filtered.sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name)
      case 'time':
        return (a.totalTimeMinutes || a.prepTimeMinutes) - (b.totalTimeMinutes || b.prepTimeMinutes)
      case 'servings':
        return a.servings - b.servings
      case 'recent':
        return createdAtMs!.get(b.id)! - createdAtMs!.get(a.id)!
      default:
        return 0
    }
  })
}
