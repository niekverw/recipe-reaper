import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import type { Recipe } from '../services/api'

const { getRecipe, updateRecipe } = vi.hoisted(() => ({ getRecipe: vi.fn(), updateRecipe: vi.fn() }))
vi.mock('../services/api', () => ({
  apiService: { getRecipe, updateRecipe, getAllTags: vi.fn().mockResolvedValue([]), constructImageUrl: (u: string) => u }
}))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, household: null }) }))
vi.mock('react-router-dom', async () => ({ ...(await vi.importActual('react-router-dom')), useParams: () => ({ id: 'r1' }) }))

const recipe = (o: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Soup', description: 'Warm', prepTimeMinutes: 10, servings: 4, ingredients: ['1 onion'],
  instructions: ['Cook'], visibility: 'household', createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', ...o
})
const renderPage = async (o: Partial<Recipe>) => {
  getRecipe.mockResolvedValue(recipe(o))
  renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)
  await screen.findByRole('heading', { level: 1, name: 'Soup' })
}

describe('recipe detail: source and tags line', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('shows nothing about tags to a viewer when there are none', async () => {
    await renderPage({ canEdit: false, tags: [] })
    expect(screen.queryByText(/Folder|None|Tags:/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add tag|Edit tags/ })).not.toBeInTheDocument()
  })

  it('offers the owner Add tag when there are none', async () => {
    await renderPage({ canEdit: true, tags: [] })
    await userEvent.click(screen.getByRole('button', { name: 'Add tag' }))
    expect(screen.getByPlaceholderText('Add tag...')).toHaveFocus()
  })

  it('shows tags without remove buttons until the owner edits them', async () => {
    await renderPage({ canEdit: true, tags: ['Dinner', 'Quick'] })
    expect(screen.getByRole('button', { name: 'Dinner' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove tag/ })).not.toBeInTheDocument()
    updateRecipe.mockResolvedValue(recipe({ canEdit: true, tags: ['Quick'] }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove tag: Dinner' }))
    await waitFor(() => expect(updateRecipe).toHaveBeenCalledWith('r1', { tags: ['Quick'] }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Dinner' })).not.toBeInTheDocument())
  })

  it('keeps the tag editor open while focus moves to a remove button', async () => {
    await renderPage({ canEdit: true, tags: ['Dinner', 'Quick'] })
    await userEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Remove tag: Quick' })).toHaveFocus()
    await new Promise(r => setTimeout(r, 300))
    expect(screen.getByPlaceholderText('Add tag...')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove tag: Quick' })).toBeInTheDocument()
  })

  it('puts the source before the description', async () => {
    await renderPage({ sourceUrl: 'https://www.example.com/x' })
    const link = screen.getByRole('link', { name: 'example.com' })
    expect(link.compareDocumentPosition(screen.getByText('Warm')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('leaves out Prep when it is 0, and Instructions and Ingredients are both h2', async () => {
    await renderPage({ prepTimeMinutes: 0 })
    expect(screen.queryByText('Prep')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Instructions' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Ingredients' })).toBeInTheDocument()
  })

  it('keeps the comments button after a tag change, whose response has no comment fields', async () => {
    await renderPage({ canEdit: true, tags: ['Dinner'], canComment: true, commentCount: 3 })
    expect(screen.getByRole('button', { name: 'Comments (3)' })).toBeInTheDocument()
    updateRecipe.mockResolvedValue(recipe({ canEdit: true, tags: [] }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove tag: Dinner' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Dinner' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Comments (3)' })).toBeInTheDocument()
  })
})
