import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import RecipesPage from '../pages/RecipesPage'
import type { Recipe } from '../services/api'

const { mockGetRecipe, mockCopyRecipe, mockNavigate } = vi.hoisted(() => ({
  mockGetRecipe: vi.fn(),
  mockCopyRecipe: vi.fn(),
  mockNavigate: vi.fn()
}))

vi.mock('../services/api', () => ({
  apiService: {
    getRecipe: mockGetRecipe,
    copyRecipe: mockCopyRecipe,
    deleteRecipe: vi.fn(),
    constructImageUrl: (url: string) => url
  }
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, household: { id: 'h1' }, isLoading: false })
}))

vi.mock('../hooks/useRecipes', async () => {
  const summary = {
    id: 'src1', name: 'Source', description: 'd', visibility: 'public', userId: 'other', tags: [],
    prepTimeMinutes: 5, servings: 2, createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', canEdit: false
  }
  return {
    useRecipes: () => ({
      recipes: [summary], total: 1, isLoading: false, isFetchingNextPage: false, hasNextPage: false,
      isFetchNextPageError: false, fetchNextPage: vi.fn(), error: null, refetch: vi.fn()
    }),
    useAvailableTags: () => []
  }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({ id: 'src1' }) }
})

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'src1', name: 'Source', description: 'd', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], visibility: 'household',
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', ...over
})

describe('copy actions use the server endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCopyRecipe.mockResolvedValue(recipe({ id: 'new1' }))
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  it('detail page toolbar copies via API then opens the edit page', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: true }))
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Copy recipe' }))
    await waitFor(() => expect(mockCopyRecipe).toHaveBeenCalledWith('src1', { householdId: 'h1' }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/recipe/new1/edit'))
    expect(mockNavigate).not.toHaveBeenCalledWith('/add-recipe', expect.anything())
  })

  it('recipes list copy calls the API then opens the edit page', async () => {
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    const [copyButton] = await screen.findAllByRole('button', { name: /Copy to my recipes/ })
    await userEvent.click(copyButton)
    await waitFor(() => expect(mockCopyRecipe).toHaveBeenCalledWith('src1', { householdId: 'h1' }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/recipe/new1/edit'))
    expect(mockGetRecipe).not.toHaveBeenCalled()
  })

  it('recipes list ignores a second tap while a copy is in flight, and allows one after a failure', async () => {
    let reject!: (e: Error) => void
    mockCopyRecipe.mockReturnValueOnce(new Promise((_, r) => { reject = r }))
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    const [copyButton] = await screen.findAllByRole('button', { name: /Copy to my recipes/ })
    fireEvent.click(copyButton)
    fireEvent.click(copyButton)
    expect(mockCopyRecipe).toHaveBeenCalledTimes(1)
    reject(new Error('nope'))
    await screen.findByText('nope')
    fireEvent.click(copyButton)
    await waitFor(() => expect(mockCopyRecipe).toHaveBeenCalledTimes(2))
  })
})

describe('detail page provenance and chef notes permission', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows a "Copied from" link when the original exists', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ copiedFrom: 'orig1', copiedFromName: 'Original Soup' }))
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    const link = await screen.findByRole('link', { name: 'Original Soup' })
    expect(link).toHaveAttribute('href', '/recipe/orig1')
  })

  it('hides "Copied from" when the original is gone', async () => {
    mockGetRecipe.mockResolvedValue(recipe())
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    await screen.findByText('Source')
    expect(screen.queryByText(/Copied from/)).not.toBeInTheDocument()
  })

  it('shows Enhance with AI only for editors', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: false }))
    const { unmount } = renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    await screen.findByText('Source')
    expect(screen.queryByRole('button', { name: /Enhance with AI/ })).not.toBeInTheDocument()
    unmount()

    mockGetRecipe.mockResolvedValue(recipe({ canEdit: true }))
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: /Enhance with AI/ })).toBeInTheDocument()
  })
})
