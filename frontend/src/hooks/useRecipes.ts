import { useCallback, useEffect, useState } from 'react'
import { apiService, Recipe } from '../services/api'

export type RecipeScope = 'my' | 'public' | 'all'

export interface UseRecipesResult {
  recipes: Recipe[]
  loading: boolean
  error: string | null
  setError: (error: string | null) => void
  reload: () => Promise<void>
  /** Remove a recipe from the local list (e.g. after a successful delete). */
  removeRecipe: (id: string) => void
}

/**
 * Loads recipes for a scope. Refetches only when the scope changes (or on reload()).
 * The page depends solely on this return shape so the internals can be swapped
 * (e.g. for a query library with server-side paging/filtering).
 */
export function useRecipes(scope: RecipeScope): UseRecipesResult {
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      setRecipes(await apiService.getRecipes({ scope }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recipes')
      console.error('Failed to load recipes:', err)
    } finally {
      setLoading(false)
    }
  }, [scope])

  useEffect(() => {
    reload()
  }, [reload])

  const removeRecipe = useCallback((id: string) => {
    setRecipes(prev => prev.filter(r => r.id !== id))
  }, [])

  return { recipes, loading, error, setError, reload, removeRecipe }
}

/** Loads all known tags; refetches when the scope changes. */
export function useAvailableTags(scope: RecipeScope): string[] {
  const [tags, setTags] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    apiService.getAllTags()
      .then(result => { if (!cancelled) setTags(result) })
      .catch(err => console.error('Failed to load available tags:', err))
    return () => { cancelled = true }
  }, [scope])

  return tags
}
