import { act, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import type { Recipe } from '../services/api'

const { getRecipe, enhanceRecipe } = vi.hoisted(() => ({ getRecipe: vi.fn(), enhanceRecipe: vi.fn() }))

vi.mock('../services/api', () => ({
  apiService: {
    getRecipe, enhanceRecipe,
    getComments: vi.fn().mockResolvedValue([]),
    getAllTags: vi.fn().mockResolvedValue([]),
    constructImageUrl: (url: string) => url
  }
}))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, household: { id: 'h1' }, isLoading: false })
}))

const recipe = (id: string): Recipe => ({
  id, name: `Recipe ${id}`, description: 'd', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], visibility: 'household',
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', canEdit: true
})

function Goto() {
  const navigate = useNavigate()
  return <button onClick={() => navigate('/recipe/r2')}>go to r2</button>
}

describe('chef notes "Enhancing..." state', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    getRecipe.mockImplementation((id: string) => Promise.resolve(recipe(id)))
  })

  it('belongs to the recipe that started it, not to another recipe opened meanwhile', async () => {
    let finish!: (r: { recipe: Recipe }) => void
    enhanceRecipe.mockReturnValue(new Promise(r => { finish = r }))
    renderWithProviders(
      <MemoryRouter initialEntries={['/recipe/r1']}>
        <Goto />
        <Routes><Route path="/recipe/:id" element={<RecipeDetailPage />} /></Routes>
      </MemoryRouter>
    )
    await userEvent.click(await screen.findByRole('button', { name: /Enhance with AI/ }))
    expect(screen.getByRole('button', { name: /Enhancing/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'go to r2' }))
    expect(await screen.findByRole('heading', { name: 'Recipe r2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Enhance with AI/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Enhancing/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+s$/)).not.toBeInTheDocument()

    await act(async () => { finish({ recipe: { ...recipe('r1'), aiEnhancedNotes: 'notes' } }) })
    expect(screen.getByRole('button', { name: /Enhance with AI/ })).toBeInTheDocument()
    expect(screen.queryByText('notes')).not.toBeInTheDocument()
  })
})
