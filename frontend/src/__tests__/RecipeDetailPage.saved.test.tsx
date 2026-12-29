import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import type { Recipe } from '../services/api'

const { getRecipe, saved } = vi.hoisted(() => ({ getRecipe: vi.fn(), saved: vi.fn() }))
vi.mock('../services/api', () => ({
  apiService: { getRecipe, getAllTags: vi.fn().mockResolvedValue([]), constructImageUrl: (u: string) => u }
}))
vi.mock('../offline/library', () => ({ getSavedRecipe: saved, library: { remove: vi.fn() } }))
vi.mock('../offline/recent', () => ({ recent: { touch: vi.fn(), remove: vi.fn() } }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, household: null }) }))
vi.mock('react-router-dom', async () => ({ ...(await vi.importActual('react-router-dom')), useParams: () => ({ id: 'r1' }) }))

const recipe = (name: string): Recipe => ({
  id: 'r1', name, description: '', prepTimeMinutes: 1, servings: 4, ingredients: ['1 onion'],
  instructions: ['Cook'], visibility: 'household', createdAt: '', updatedAt: ''
})

describe('recipe detail on a slow server', () => {
  it('shows the saved copy after 3s, then swaps in the server copy keeping ticked ingredients', async () => {
    let answer: (r: Recipe) => void = () => {}
    getRecipe.mockReturnValue(new Promise<Recipe>(r => { answer = r }))
    saved.mockResolvedValue({ recipe: recipe('Saved soup'), savedAt: Date.now() })
    renderWithProviders(<MemoryRouter><RecipeDetailPage /></MemoryRouter>)

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    await screen.findByRole('heading', { level: 1, name: 'Saved soup' }, { timeout: 6000 })
    expect(screen.getByText(/loading the latest version/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: '1 onion' }))

    await act(async () => answer(recipe('Fresh soup')))
    expect(screen.getByRole('heading', { level: 1, name: 'Fresh soup' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '1 onion' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText(/Saved copy from/)).not.toBeInTheDocument()
  }, 15_000)
})
