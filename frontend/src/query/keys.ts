import type { RecipeScope, RecipeSortBy } from '../services/api'

export type { RecipeScope }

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
  // Under `recipes`, so anything that refreshes recipes refreshes the feed too
  feed: ['recipes', 'feed'] as const,
  friends: ['friends'] as const,
  friendsList: ['friends', 'list'] as const,
  friendCode: ['friends', 'code'] as const,
  friendSearch: (q: string) => ['friends', 'search', q] as const,
  friendSuggestions: ['friends', 'suggestions'] as const,
  friendRecipes: (householdId: string) => ['friends', 'recipes', householdId] as const,
  comments: (recipeId: string) => ['comments', recipeId] as const,
  tags: (scope: RecipeScope) => ['tags', scope] as const
}
