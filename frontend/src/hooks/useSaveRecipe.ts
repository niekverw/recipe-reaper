import { useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { apiService, type Recipe } from '../services/api'
import { queryKeys } from '../query/keys'
import { useToast } from '../components/ui/Toast'

/**
 * Duplicate your own recipe (opens the editor) or save someone else's ("Save to my recipes": stays on the page).
 * Returns the saved copy for the caller to show, or undefined when it failed or is already running for that recipe.
 */
export function useSaveRecipe() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  // Latest values in refs keep `save` referentially stable for memoized cards
  const latest = useRef({ navigate, queryClient, toast })
  latest.current = { navigate, queryClient, toast }
  const running = useRef(new Set<string>())

  return useCallback(async (recipe: Pick<Recipe, 'id' | 'canEdit'>, shareToken?: string): Promise<Recipe | undefined> => {
    if (running.current.has(recipe.id)) return undefined
    running.current.add(recipe.id)
    const { navigate, queryClient, toast } = latest.current
    try {
      const { recipe: copy, alreadySaved } = await apiService.copyRecipe(recipe.id, { shareToken })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.recipes }),
        queryClient.invalidateQueries({ queryKey: queryKeys.friends })
      ])
      if (recipe.canEdit) {
        navigate(`/recipe/${copy.id}/edit`)
      } else {
        toast({
          variant: 'success',
          message: alreadySaved ? 'Already in your recipes' : 'Saved to my recipes',
          action: { label: 'Open', onClick: () => navigate(`/recipe/${copy.id}`) }
        })
      }
      return copy
    } catch (err) {
      toast({ variant: 'error', message: err instanceof Error ? err.message : 'Failed to save recipe' })
      return undefined
    } finally {
      running.current.delete(recipe.id)
    }
  }, [])
}
