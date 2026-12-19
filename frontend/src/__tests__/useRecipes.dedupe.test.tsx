import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useRecipes } from '../hooks/useRecipes'
import { apiService } from '../services/api'

const r = (id: string) => ({ id, title: id }) as never

describe('useRecipes', () => {
  it('drops recipes repeated across pages', async () => {
    const spy = vi.spyOn(apiService, 'getRecipesPage')
    spy.mockResolvedValueOnce({ recipes: [r('a'), r('b')], total: 4 })
    spy.mockResolvedValueOnce({ recipes: [r('b'), r('c')], total: 4 })
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useRecipes({ scope: 'all', search: '', tags: [], sortBy: 'newest' } as never), { wrapper })
    await waitFor(() => expect(result.current.recipes).toHaveLength(2))
    act(() => { result.current.fetchNextPage() })
    await waitFor(() => expect(result.current.recipes.map(x => x.id)).toEqual(['a', 'b', 'c']))
  })
})
