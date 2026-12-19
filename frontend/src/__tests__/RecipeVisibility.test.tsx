import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeFormPage from '../pages/RecipeFormPage'
import { RecipeMeta } from '../components/RecipeMeta'
import type { Recipe } from '../services/api'

const m = vi.hoisted(() => ({
  getRecipe: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  checkName: vi.fn()
}))

vi.mock('../services/api', () => ({
  apiService: {
    getRecipe: m.getRecipe,
    updateRecipe: m.update,
    createRecipe: m.create,
    getAllTags: vi.fn().mockResolvedValue([]),
    checkRecipeName: m.checkName,
    constructImageUrl: (u: string) => u
  }
}))

const auth = vi.hoisted(() => ({ household: { id: 'h1', name: 'The Smiths' } as { id: string; name: string } | null }))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', defaultTranslationLanguage: 'en' }, household: auth.household, isLoading: false })
}))

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Soup', description: 'desc', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup water'], instructions: ['boil'], visibility: 'friends', tags: [],
  language: 'en', canEdit: true, createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', ...over
})

const renderEdit = () =>
  renderWithProviders(
    <MemoryRouter initialEntries={['/recipe/r1/edit']}>
      <Routes>
        <Route path="/recipe/:id/edit" element={<RecipeFormPage />} />
        <Route path="/recipe/:id" element={<div>detail page</div>} />
      </Routes>
    </MemoryRouter>
  )

const pressed = (name: string) => screen.getByRole('button', { name })

describe('visibility picker in the recipe form', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    m.checkName.mockResolvedValue({ exists: false })
    auth.household = { id: 'h1', name: 'The Smiths' }
  })

  it('a new recipe defaults to Friends, with Private, Friends and Public to choose from', async () => {
    renderWithProviders(<MemoryRouter initialEntries={['/add-recipe']}><RecipeFormPage /></MemoryRouter>)
    const group = await screen.findByRole('group', { name: 'Recipe privacy' })
    expect(group).toBeInTheDocument()
    expect(pressed('Private')).toHaveAttribute('aria-pressed', 'false')
    expect(pressed('Friends')).toHaveAttribute('aria-pressed', 'true')
    expect(pressed('Public')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/your friends can see this recipe/)).toBeInTheDocument()
  })

  it('shows a one-line hint for the selected option only', async () => {
    renderWithProviders(<MemoryRouter initialEntries={['/add-recipe']}><RecipeFormPage /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Private' }))
    expect(screen.getByText('Only you and your household (The Smiths) can view and edit this recipe.')).toBeInTheDocument()
    expect(screen.queryByText(/your friends can see this recipe/)).not.toBeInTheDocument()
    await userEvent.click(pressed('Public'))
    expect(screen.getByText('Anyone can view and copy this recipe.')).toBeInTheDocument()
    expect(pressed('Public')).toHaveAttribute('aria-pressed', 'true')
    expect(pressed('Private')).toHaveAttribute('aria-pressed', 'false')
  })

  it('without a household the Private hint says only you', async () => {
    auth.household = null
    renderWithProviders(<MemoryRouter initialEntries={['/add-recipe']}><RecipeFormPage /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Private' }))
    expect(screen.getByText('Only you can view and edit this recipe.')).toBeInTheDocument()
  })

  it('an existing recipe loads with its level and saves the changed one', async () => {
    m.getRecipe.mockResolvedValue(recipe({ visibility: 'household' }))
    m.update.mockResolvedValue(recipe({ visibility: 'public' }))
    renderEdit()
    await screen.findByDisplayValue('Soup')
    expect(pressed('Private')).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(pressed('Public'))
    await waitFor(() => expect(pressed('Public')).toHaveAttribute('aria-pressed', 'true'))
    await userEvent.click(screen.getAllByRole('button', { name: /save|update/i })[0])
    await waitFor(() => expect(m.update).toHaveBeenCalled())
    expect(m.update.mock.calls[0][1]).toMatchObject({ visibility: 'public' })
    expect(m.update.mock.calls[0][1]).not.toHaveProperty('isPublic')
  })

  it('Public is refused when a public recipe has the same name, and stays on the old choice', async () => {
    m.getRecipe.mockResolvedValue(recipe({ visibility: 'friends' }))
    m.checkName.mockResolvedValue({ exists: true })
    renderEdit()
    await screen.findByDisplayValue('Soup')
    await userEvent.click(pressed('Public'))
    expect(await screen.findByText(/Cannot make recipe public/)).toBeInTheDocument()
    expect(pressed('Friends')).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('visibility in the recipe meta line', () => {
  const label = (visibility: Recipe['visibility']) => {
    const { container, unmount } = render(<RecipeMeta recipe={recipe({ visibility })} variant="text" />)
    const text = container.textContent
    unmount()
    return text
  }
  it('uses Private, Friends and Public (never "Household")', () => {
    expect(label('household')).toMatch(/^Private/)
    expect(label('friends')).toMatch(/^Friends/)
    expect(label('public')).toMatch(/^Public/)
  })
})
