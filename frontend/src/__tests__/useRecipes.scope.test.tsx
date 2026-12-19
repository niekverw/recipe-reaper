import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useRecipes, type RecipeScope } from '../hooks/useRecipes'
import { apiService } from '../services/api'

const r = (id: string) => ({ id }) as never

describe('useRecipes across tabs', () => {
  it('keeps the old list while filters change, but not when the tab changes', async () => {
    const never = new Promise<never>(() => {})
    const spy = vi.spyOn(apiService, 'getRecipesPage')
    spy.mockResolvedValueOnce({ recipes: [r('a')], total: 1 })
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    const { result, rerender } = renderHook(
      ({ scope, tags }: { scope: RecipeScope; tags: string[] }) =>
        useRecipes({ scope, search: '', tags, sortBy: 'recent', mine: false }),
      { wrapper, initialProps: { scope: 'my' as RecipeScope, tags: [] as string[] } }
    )
    await waitFor(() => expect(result.current.recipes.map(x => x.id)).toEqual(['a']))

    spy.mockReturnValue(never)
    rerender({ scope: 'my', tags: ['x'] })
    expect(result.current.recipes.map(x => x.id)).toEqual(['a'])

    rerender({ scope: 'friends', tags: ['x'] })
    expect(result.current.recipes).toEqual([])
    expect(result.current.isLoading).toBe(true)
  })
})
