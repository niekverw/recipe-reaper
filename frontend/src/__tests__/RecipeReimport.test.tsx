import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import RecipeFormPage from '../pages/RecipeFormPage'
import type { Recipe } from '../services/api'
import { ApiError } from '../offline/errors'

const m = vi.hoisted(() => ({
  getRecipe: vi.fn(),
  scrape: vi.fn(),
  update: vi.fn(),
  deleteImage: vi.fn()
}))

vi.mock('../services/api', () => ({
  apiService: {
    getRecipe: m.getRecipe,
    scrapeRecipeFromUrl: m.scrape,
    updateRecipe: m.update,
    deleteImage: m.deleteImage,
    getAllTags: vi.fn().mockResolvedValue([]),
    checkRecipeName: vi.fn().mockResolvedValue({ exists: false }),
    constructImageUrl: (u: string) => (u.startsWith('/') ? `http://localhost${u}` : u)
  }
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', defaultTranslationLanguage: 'en' }, household: { id: 'h1' }, isLoading: false })
}))

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Old name', description: 'old desc', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], isPublic: false, tags: ['dinner'],
  sourceUrl: 'https://www.example.com/pasta', language: 'nl', image: '/uploads/keep.jpg',
  canEdit: true, createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', ...over
})

const scraped = {
  recipeData: {
    name: 'New name', description: 'new desc with article text', ingredients: ['2 cups flour'],
    instructions: ['stir'], prepTimeMinutes: 10, servings: 4, image: '/uploads/scraped.jpg',
    sourceUrl: 'https://www.example.com/pasta', language: 'nl', originalScrapedData: '{"v":2}'
  }
}

const renderEdit = (url = '/recipe/r1/edit?reimport=1') =>
  renderWithProviders(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/recipe/:id/edit" element={<RecipeFormPage />} />
        <Route path="/recipe/:id" element={<div>detail page</div>} />
      </Routes>
    </MemoryRouter>
  )

describe('re-import from source: detail page action', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  const renderDetail = () => renderWithProviders(
    <MemoryRouter initialEntries={['/recipe/r1']}>
      <Routes>
        <Route path="/recipe/:id" element={<RecipeDetailPage />} />
        <Route path="/recipe/:id/edit" element={<div>edit page</div>} />
      </Routes>
    </MemoryRouter>
  )

  it('is shown for canEdit + sourceUrl and navigates with ?reimport=1', async () => {
    m.getRecipe.mockResolvedValue(recipe())
    renderDetail()
    await userEvent.click(await screen.findByRole('button', { name: 'Re-import from source' }))
    expect(await screen.findByText('edit page')).toBeInTheDocument()
  })

  it('is hidden without canEdit or without sourceUrl', async () => {
    m.getRecipe.mockResolvedValue(recipe({ canEdit: false }))
    const { unmount } = renderDetail()
    await screen.findByRole('button', { name: 'Copy recipe' })
    expect(screen.queryByRole('button', { name: 'Re-import from source' })).not.toBeInTheDocument()
    unmount()

    m.getRecipe.mockResolvedValue(recipe({ sourceUrl: undefined }))
    renderDetail()
    await screen.findByRole('button', { name: 'Edit recipe' })
    expect(screen.queryByRole('button', { name: 'Re-import from source' })).not.toBeInTheDocument()
  })

  it('shows the stale notice only when stale + canEdit', async () => {
    const notes = JSON.stringify({ v: 2, keyTips: ['x'], generatedAt: '2026-01-01T00:00:00.000Z' })
    m.getRecipe.mockResolvedValue(recipe({ aiEnhancedNotes: notes, aiNotesStale: true }))
    const { unmount } = renderDetail()
    expect(await screen.findByText(/re-imported after these notes were generated/)).toBeInTheDocument()
    unmount()

    m.getRecipe.mockResolvedValue(recipe({ aiEnhancedNotes: notes, aiNotesStale: false }))
    renderDetail()
    await screen.findByRole('button', { name: 'Regenerate' })
    expect(screen.queryByText(/re-imported after these notes were generated/)).not.toBeInTheDocument()
  })
})

describe('re-import from source: edit page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.getRecipe.mockResolvedValue(recipe())
    m.scrape.mockResolvedValue(scraped)
    m.update.mockResolvedValue(recipe({ id: 'r1' }))
  })

  it('?reimport=1 scrapes once with the recipe sourceUrl and language, then Save sends provenance and keeps tags/image', async () => {
    renderEdit()
    await waitFor(() => expect(m.scrape).toHaveBeenCalledTimes(1))
    expect(m.scrape).toHaveBeenCalledWith('https://www.example.com/pasta', 'nl', undefined, true, expect.any(AbortSignal))

    await userEvent.click(await screen.findByRole('button', { name: 'Overwrite' }))
    expect(await screen.findByText(/Re-imported from example\.com/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('New name')).toBeInTheDocument()
    // scraped image is not used -> deleted
    await waitFor(() => expect(m.deleteImage).toHaveBeenCalledWith('scraped.jpg'))

    await userEvent.click(screen.getAllByRole('button', { name: /save|update/i })[0])
    await waitFor(() => expect(m.update).toHaveBeenCalled())
    const [id, payload] = m.update.mock.calls[0]
    expect(id).toBe('r1')
    expect(payload).toMatchObject({
      name: 'New name', description: 'new desc with article text', tags: ['dinner'], isPublic: false,
      image: '/uploads/keep.jpg', sourceUrl: 'https://www.example.com/pasta', language: 'nl',
      originalScrapedData: '{"v":2}'
    })
    expect(m.scrape).toHaveBeenCalledTimes(1)
  })

  it('Undo restores the previously loaded values and the save does not send provenance', async () => {
    renderEdit()
    await userEvent.click(await screen.findByRole('button', { name: 'Overwrite' }))
    await screen.findByText(/Re-imported from example\.com/)
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByDisplayValue('Old name')).toBeInTheDocument()
    expect(screen.queryByText(/Re-imported from/)).not.toBeInTheDocument()

    await userEvent.click(screen.getAllByRole('button', { name: /save|update/i })[0])
    await waitFor(() => expect(m.update).toHaveBeenCalled())
    expect(m.update.mock.calls[0][1].originalScrapedData).toBeUndefined()
  })

  it('without ?reimport=1 nothing is scraped automatically', async () => {
    renderEdit('/recipe/r1/edit')
    await screen.findByDisplayValue('Old name')
    expect(screen.getByRole('heading', { name: 'Re-import from source' })).toBeInTheDocument()
    expect(m.scrape).not.toHaveBeenCalled()
  })

  it('uses the scraped image when the recipe has none', async () => {
    m.getRecipe.mockResolvedValue(recipe({ image: undefined }))
    renderEdit()
    await userEvent.click(await screen.findByRole('button', { name: 'Overwrite' }))
    await screen.findByText(/Re-imported from/)
    expect(m.deleteImage).not.toHaveBeenCalled()
    await userEvent.click(screen.getAllByRole('button', { name: /save|update/i })[0])
    await waitFor(() => expect(m.update).toHaveBeenCalled())
    expect(m.update.mock.calls[0][1].image).toBe('/uploads/scraped.jpg')
  })
})

describe('re-import from source: failures', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.getRecipe.mockResolvedValue(recipe())
    m.update.mockResolvedValue(recipe({ id: 'r1' }))
  })

  it.each([
    ['SOURCE_NOT_FOUND', 'the page was not found or has been removed'],
    ['SOURCE_BLOCKED', 'the site blocked the request'],
    ['SOURCE_UNREACHABLE', 'the site is unreachable or timed out'],
    ['SOURCE_NO_RECIPE', 'the page no longer contains a recipe'],
    [undefined, 'the import failed']
  ])('code %s shows a clear message and leaves the form unchanged', async (code, reason) => {
    m.scrape.mockRejectedValue(new ApiError('raw backend message', 404, code))
    renderEdit()
    expect(await screen.findByText(`Couldn't re-import from example.com: ${reason}. Your recipe is unchanged.`)).toBeInTheDocument()
    expect(screen.getByDisplayValue('Old name')).toBeInTheDocument()
    expect(screen.getByDisplayValue('old desc')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Overwrite' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Re-imported from/)).not.toBeInTheDocument()
    expect(m.deleteImage).not.toHaveBeenCalled()
    expect(m.scrape).toHaveBeenCalledTimes(1)
  })
})

describe('show changes (edit form)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.getRecipe.mockResolvedValue(recipe())
    m.scrape.mockResolvedValue(scraped)
  })

  it('is hidden when unchanged and visible after editing a field', async () => {
    renderEdit('/recipe/r1/edit')
    const name = await screen.findByDisplayValue('Old name')
    expect(screen.queryByRole('button', { name: 'Show changes' })).not.toBeInTheDocument()
    await userEvent.type(name, 'X')
    const buttons = await screen.findAllByRole('button', { name: 'Show changes' })
    await userEvent.click(buttons[0])
    expect(await screen.findByRole('heading', { name: 'Changes' })).toBeInTheDocument()
    expect(document.querySelector('ins')).toHaveTextContent('X')
  })

  it('after a re-import the banner link shows the description diff', async () => {
    renderEdit()
    await userEvent.click(await screen.findByRole('button', { name: 'Overwrite' }))
    await screen.findByText(/Re-imported from example\.com/)
    const buttons = screen.getAllByRole('button', { name: 'Show changes' })
    await userEvent.click(buttons[0])
    expect(await screen.findByText('Description')).toBeInTheDocument()
    expect(document.querySelector('del')).toBeInTheDocument()
    expect(document.body.textContent).toContain('article text')
  })
})
