import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import RecipesPage from '../pages/RecipesPage'
import type { Recipe } from '../services/api'

const { mockGetRecipe, mockCopyRecipe, mockNavigate, listState } = vi.hoisted(() => ({
  mockGetRecipe: vi.fn(),
  mockCopyRecipe: vi.fn(),
  mockNavigate: vi.fn(),
  listState: { savedRecipeId: undefined as string | undefined, canEdit: false }
}))

vi.mock('../services/api', () => ({
  apiService: {
    getRecipe: mockGetRecipe,
    copyRecipe: mockCopyRecipe,
    deleteRecipe: vi.fn(),
    constructImageUrl: (url: string) => url
  }
}))

const auth = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null }))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: auth.user, household: { id: 'h1' }, isLoading: false })
}))

vi.mock('../hooks/useFriends', () => ({ useFriends: () => ({ data: { friends: [], incoming: [], outgoing: [] } }) }))

vi.mock('../hooks/useRecipes', async () => {
  const summary = {
    id: 'src1', name: 'Source', description: 'd', visibility: 'public', userId: 'other', tags: [],
    prepTimeMinutes: 5, servings: 2, createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', canEdit: false
  }
  return {
    useRecipes: () => ({
      recipes: [{ ...summary, canEdit: listState.canEdit, savedRecipeId: listState.savedRecipeId }], total: 1, isLoading: false, isFetchingNextPage: false, hasNextPage: false,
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
    auth.user = { id: 'u1' }
    listState.savedRecipeId = undefined
    listState.canEdit = false
    mockCopyRecipe.mockResolvedValue({ recipe: recipe({ id: 'new1' }), alreadySaved: false })
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  it('detail page: your own recipe has no Duplicate or Save button', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: true }))
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Edit recipe' })
    expect(screen.queryByRole('button', { name: /Duplicate|Save to my recipes|In your recipes/ })).not.toBeInTheDocument()
  })

  it("detail page: saving someone else's recipe stays on the page and the button becomes In your recipes", async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: false, visibility: 'friends' }))
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Save to my recipes' }))
    await waitFor(() => expect(mockCopyRecipe).toHaveBeenCalledWith('src1', { shareToken: undefined }))
    expect(await screen.findByRole('button', { name: 'In your recipes' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save to my recipes' })).not.toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalledWith(expect.stringContaining('/edit'))
    await userEvent.click(screen.getByRole('button', { name: 'In your recipes' }))
    expect(mockNavigate).toHaveBeenCalledWith('/recipe/new1')
  })

  it('detail page: an already saved recipe opens the existing copy, and says "Saved from @username" on the copy', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: false, savedRecipeId: 'mine9' }))
    const { unmount } = renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'In your recipes' }))
    expect(mockNavigate).toHaveBeenCalledWith('/recipe/mine9')
    expect(mockCopyRecipe).not.toHaveBeenCalled()
    unmount()

    mockGetRecipe.mockResolvedValue(recipe({ canEdit: true, copiedFrom: 'orig1', copiedFromName: 'Original Soup', copiedFromUsername: 'ann' }))
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    const link = await screen.findByRole('link', { name: '@ann' })
    expect(link).toHaveAttribute('href', '/recipe/orig1')
    expect(screen.getByText(/Saved from/)).toBeInTheDocument()
    expect(screen.queryByText(/import/i)).not.toBeInTheDocument()
  })

  it('detail page: signed-out visitors get no save or duplicate button', async () => {
    auth.user = null
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: false, visibility: 'public' }))
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Share recipe' })
    expect(screen.queryByRole('button', { name: /Save to my recipes|In your recipes|Duplicate recipe/ })).not.toBeInTheDocument()
  })

  it('recipes list: saving calls the API and stays on the page', async () => {
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    const [saveButton] = await screen.findAllByRole('button', { name: 'Save to my recipes' })
    await userEvent.click(saveButton)
    await waitFor(() => expect(mockCopyRecipe).toHaveBeenCalledWith('src1', { shareToken: undefined }))
    expect(await screen.findByText('Saved to my recipes')).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(mockGetRecipe).not.toHaveBeenCalled()
  })

  it('recipes list: says when the recipe was already in your recipes', async () => {
    mockCopyRecipe.mockResolvedValue({ recipe: recipe({ id: 'old1' }), alreadySaved: true })
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    await userEvent.click((await screen.findAllByRole('button', { name: 'Save to my recipes' }))[0])
    expect(await screen.findByText('Already in your recipes')).toBeInTheDocument()
  })

  it('recipes list: a saved recipe shows In your recipes and opens the copy', async () => {
    listState.savedRecipeId = 'mine1'
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    await userEvent.click((await screen.findAllByRole('button', { name: 'In your recipes' }))[0])
    expect(mockNavigate).toHaveBeenCalledWith('/recipe/mine1')
    expect(screen.queryByRole('button', { name: 'Save to my recipes' })).not.toBeInTheDocument()
  })

  it('recipes list: Duplicate is in the card menu for your own recipe and opens the copy for editing', async () => {
    listState.canEdit = true
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    await screen.findByRole('link', { name: 'Source' })
    expect(screen.queryByRole('button', { name: /Duplicate recipe/ })).not.toBeInTheDocument()
    // the card has a desktop and a phone menu (CSS hides one)
    const [trigger] = screen.getAllByRole('button', { name: 'Actions for Source' })
    expect(trigger).toBeInTheDocument()
    await userEvent.click(trigger)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Duplicate' }))
    await waitFor(() => expect(mockCopyRecipe).toHaveBeenCalledWith('src1', { shareToken: undefined }))
  })

  it('recipes list: signed-out visitors get no save buttons', async () => {
    auth.user = null
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    await screen.findByRole('link', { name: 'Source' })
    expect(screen.queryByRole('button', { name: /Save to my recipes|Duplicate/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actions for/ })).not.toBeInTheDocument()
  })

  it('recipes list ignores a second tap while a save is in flight, and allows one after a failure', async () => {
    let reject!: (e: Error) => void
    mockCopyRecipe.mockReturnValueOnce(new Promise((_, r) => { reject = r }))
    renderWithProviders(<MemoryRouter><RecipesPage /></MemoryRouter>)
    const [saveButton] = await screen.findAllByRole('button', { name: 'Save to my recipes' })
    fireEvent.click(saveButton)
    fireEvent.click(saveButton)
    expect(mockCopyRecipe).toHaveBeenCalledTimes(1)
    reject(new Error('nope'))
    await screen.findByText('nope')
    fireEvent.click(saveButton)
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
