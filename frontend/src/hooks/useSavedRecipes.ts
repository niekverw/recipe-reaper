import { useEffect, useMemo, useState } from 'react'
import type { Recipe, RecipeSortBy } from '../services/api'
import type { RecipeScope } from '../query/keys'
import type { User } from '../types/user'
import { getSavedRecipes } from '../offline/library'
import { IngredientHelper } from '../utils/ingredientHelper'

export interface SavedRecipesFilter {
  scope: RecipeScope
  search: string
  tags: string[]
  sortBy: RecipeSortBy
  mine: boolean
}

function matchesText(recipe: Recipe, search: string) {
  return [recipe.name, ...IngredientHelper.getAllIngredients(recipe.ingredients ?? []), ...(recipe.tags ?? [])]
    .some(text => text.toLowerCase().includes(search))
}

const time = (r: Recipe) => r.totalTimeMinutes ?? r.prepTimeMinutes

/** Same orders as the server (SORT_ORDER in recipeModel.ts) */
const COMPARE: Record<RecipeSortBy, (a: Recipe, b: Recipe) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  time: (a, b) => time(a) - time(b),
  servings: (a, b) => a.servings - b.servings,
  recent: (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
}

/** The filters of the recipes page, applied to what is saved on this device. */
export function filterSaved(all: Recipe[], user: User, { scope, search, tags, sortBy, mine }: SavedRecipesFilter): Recipe[] {
  const query = search.trim().toLowerCase()
  const isOwn = (r: Recipe) => r.userId === user.id || (!!r.householdId && r.householdId === user.householdId)
  return all
    // The first tab shows everything saved, so opened recipes of others are easy to find
    .filter(r => scope === 'my' || (!isOwn(r) && r.visibility === scope))
    .filter(r => !mine || r.userId === user.id)
    .filter(r => tags.every(t => r.tags?.includes(t)))
    .filter(r => !query || matchesText(r, query))
    .sort(COMPARE[sortBy])
}

/** Recipes readable without a connection. `recipes` is null while inactive or still reading. */
export function useSavedRecipes(user: User | null, active: boolean, filter: SavedRecipesFilter) {
  const [all, setAll] = useState<Recipe[] | null>(null)
  const userId = user?.id

  useEffect(() => {
    setAll(null)
    if (!active || !userId) return
    let cancelled = false
    void getSavedRecipes(userId).then(list => { if (!cancelled) setAll(list) })
    return () => { cancelled = true }
  }, [active, userId])

  const { scope, search, tags, sortBy, mine } = filter
  const recipes = useMemo(
    () => (all && user ? filterSaved(all, user, { scope, search, tags, sortBy, mine }) : null),
    [all, user, scope, search, tags, sortBy, mine]
  )
  const savedTags = useMemo(() => [...new Set((all ?? []).flatMap(r => r.tags ?? []))].sort(), [all])
  return { recipes, tags: savedTags, nothingSaved: all?.length === 0 }
}
