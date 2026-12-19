import { act, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeFormPage from '../pages/RecipeFormPage'

const m = vi.hoisted(() => ({ scrape: vi.fn() }))

vi.mock('../services/api', () => ({
  apiService: {
    scrapeRecipeFromUrl: m.scrape,
    getAllTags: vi.fn().mockResolvedValue([]),
    checkRecipeName: vi.fn().mockResolvedValue({ exists: false }),
    constructImageUrl: (u: string) => u
  }
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', defaultTranslationLanguage: 'en' }, household: { id: 'h1' }, isLoading: false })
}))

const URL_ = 'https://www.example.com/pasta'
const scraped = { recipeData: { name: 'Scraped', description: 'd', ingredients: ['1 egg'], instructions: ['cook'], sourceUrl: URL_ } }

/** A scrape that stays pending until resolved, and rejects with AbortError when its signal aborts. */
function pendingScrape() {
  let resolve!: (v: unknown) => void
  let signal: AbortSignal | undefined
  m.scrape.mockImplementation((_u, _l, _c, _p, s?: AbortSignal) => new Promise((res, rej) => {
    signal = s
    resolve = res
    s?.addEventListener('abort', () => rej(new DOMException('Aborted', 'AbortError')))
  }))
  return { resolve: (v: unknown) => resolve(v), getSignal: () => signal }
}

const startImport = async () => {
  renderWithProviders(<MemoryRouter initialEntries={['/recipe/new']}><RecipeFormPage /></MemoryRouter>)
  fireEvent.change(screen.getByPlaceholderText('https://example.com/recipe'), { target: { value: URL_ } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^import$/i })) })
}

const dialogCancel = () => within(screen.getByRole('dialog', { name: 'Importing recipe' })).getByRole('button', { name: 'Cancel' })

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe('AI progress dialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })
  afterEach(() => { vi.useRealTimers() })

  it('shows during a URL import, advances stages, and closes after', async () => {
    const p = pendingScrape()
    await startImport()
    expect(screen.getByRole('dialog', { name: 'Importing recipe' })).toBeInTheDocument()
    expect(screen.getByText('Fetching the page…')).toBeInTheDocument()
    expect(screen.queryByText(/backup model/)).not.toBeInTheDocument()

    await advance(3500)
    expect(screen.getByText('Reading the recipe…')).toBeInTheDocument()
    await advance(5000)
    expect(screen.getByText('Formatting the description…')).toBeInTheDocument()
    await advance(7000)
    expect(screen.getByText(/backup model is being used/)).toBeInTheDocument()

    await act(async () => { p.resolve(scraped) })
    expect(screen.queryByRole('dialog', { name: 'Importing recipe' })).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Scraped')).toBeInTheDocument()
  })

  it('focuses Cancel; cancelling aborts the request and leaves the form unchanged', async () => {
    const p = pendingScrape()
    await startImport()
    const cancel = dialogCancel()
    expect(cancel).toHaveFocus()
    await act(async () => { fireEvent.click(cancel) })
    expect(p.getSignal()?.aborted).toBe(true)
    expect(screen.queryByRole('dialog', { name: 'Importing recipe' })).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('Scraped')).not.toBeInTheDocument()
    expect(screen.queryByText(/took too long/)).not.toBeInTheDocument()
    expect(screen.getByText('Import cancelled')).toBeInTheDocument()
  })

  it('ignores a late response after cancel', async () => {
    // ignores the abort signal and resolves anyway
    let resolve!: (v: unknown) => void
    m.scrape.mockImplementation(() => new Promise((res) => { resolve = res }))
    await startImport()
    await act(async () => { fireEvent.click(dialogCancel()) })
    await act(async () => { resolve(scraped) })
    expect(screen.queryByDisplayValue('Scraped')).not.toBeInTheDocument()
  })

  it('aborts after 100 s and shows the timeout message', async () => {
    const p = pendingScrape()
    await startImport()
    await advance(100_500)
    expect(p.getSignal()?.aborted).toBe(true)
    expect(screen.queryByRole('dialog', { name: 'Importing recipe' })).not.toBeInTheDocument()
    expect(screen.getByText('The import took too long. Please try again.')).toBeInTheDocument()
  })
})
