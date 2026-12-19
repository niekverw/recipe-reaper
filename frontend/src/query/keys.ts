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
  friends: ['friends'] as const,
  friendsList: ['friends', 'list'] as const,
  friendCode: ['friends', 'code'] as const,
  friendSearch: (q: string) => ['friends', 'search', q] as const,
  friendSuggestions: ['friends', 'suggestions'] as const,
  friendRecipes: (householdId: string) => ['friends', 'recipes', householdId] as const,
  tags: (scope: RecipeScope) => ['tags', scope] as const
}
