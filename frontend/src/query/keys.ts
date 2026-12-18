import type { RecipeSortBy } from '../services/api'

export type RecipeScope = 'my' | 'public' | 'all'

export interface RecipeListKeyParams {
  scope: RecipeScope
  search: string
  tags: string[]
  sortBy: RecipeSortBy
  mine: boolean
}

export const queryKeys = {
  recipes: ['recipes'] as const,
  recipeList: (params: RecipeListKeyParams) => ['recipes', 'list', params] as const,
  tags: (scope: RecipeScope) => ['tags', scope] as const
}
