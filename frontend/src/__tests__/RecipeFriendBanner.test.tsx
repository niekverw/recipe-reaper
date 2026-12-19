import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'

const { mockGetRecipe, previewMock } = vi.hoisted(() => ({ mockGetRecipe: vi.fn(), previewMock: vi.fn() }))

vi.mock('../services/api', () => ({
  apiService: { getRecipe: mockGetRecipe, constructImageUrl: (url: string) => url }
}))
vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { previewLink: previewMock } }
})
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, household: null, isLoading: false })
}))
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useParams: () => ({ id: 'r1' }) }
})

const recipe = {
  id: 'r1', name: 'Lasagna', description: 'd', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], visibility: 'public',
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z'
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  mockGetRecipe.mockResolvedValue(recipe)
  previewMock.mockResolvedValue({ household: { name: 'The Smiths', members: [{ username: 'ann' }] }, relationship: null })
})

describe('recipe opened from a friend link', () => {
  it('shows the sign-up banner when the link has ?f=', async () => {
    renderWithProviders(<MemoryRouter initialEntries={['/recipe/r1?f=abc']}><RecipeDetailPage /></MemoryRouter>)
    expect(await screen.findByText(/be friends with/)).toBeInTheDocument()
    expect(previewMock).toHaveBeenCalledWith('abc')
  })

  it('shows no banner without ?f=', async () => {
    renderWithProviders(<MemoryRouter initialEntries={['/recipe/r1']}><RecipeDetailPage /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Lasagna' })).toBeInTheDocument()
    expect(previewMock).not.toHaveBeenCalled()
  })
})
