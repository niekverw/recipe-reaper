import { renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { vi, describe, it, expect } from 'vitest'
import { createTestQueryClient } from '../test/renderWithProviders'
import { useAvailableTags } from '../hooks/useRecipes'

const { getAllTags } = vi.hoisted(() => ({ getAllTags: vi.fn() }))
vi.mock('../services/api', () => ({ apiService: { getAllTags } }))

describe('useAvailableTags', () => {
  it.each(['my', 'public', 'all'] as const)('asks for the tags of the %s scope only', async (scope) => {
    getAllTags.mockResolvedValue(['Dinner'])
    const client = createTestQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useAvailableTags(scope), { wrapper })
    await waitFor(() => expect(result.current).toEqual(['Dinner']))
    expect(getAllTags).toHaveBeenCalledWith(scope)
  })
})
