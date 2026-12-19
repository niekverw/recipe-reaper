import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import type { Recipe } from '../services/api'

const { mockGetRecipe, mockCopyRecipe, mockWriteText } = vi.hoisted(() => ({
  mockGetRecipe: vi.fn(),
  mockCopyRecipe: vi.fn(),
  mockWriteText: vi.fn()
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

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn(), useParams: () => ({ id: 'r1' }) }
})

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Lasagna', description: 'd', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], isPublic: false,
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', ...over
})

function LocationDisplay() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

function renderAt(path: string) {
  return renderWithProviders(
    <MemoryRouter initialEntries={[path]}>
      <RecipeDetailPage />
      <LocationDisplay />
    </MemoryRouter>
  )
}

async function share() {
  await userEvent.click(await screen.findByRole('button', { name: 'Share recipe' }))
  await waitFor(() => expect(mockWriteText).toHaveBeenCalled())
  return mockWriteText.mock.calls[0][0] as string
}

describe('recipe share links', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    // No Web Share API in jsdom: the page falls back to copying the link
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: mockWriteText }, configurable: true })
    mockWriteText.mockResolvedValue(undefined)
  })

  it("an editor shares a private recipe with the recipe's share token", async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: true, shareToken: 'tok123' }))
    renderAt('/recipe/r1')
    expect(await share()).toBe(`${window.location.origin}/recipe/r1?s=tok123`)
    expect(mockGetRecipe).toHaveBeenCalledWith('r1', undefined)
  })

  it('a public recipe is shared as a plain link', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ isPublic: true, canEdit: true, shareToken: 'tok123' }))
    renderAt('/recipe/r1')
    expect(await share()).toBe(`${window.location.origin}/recipe/r1`)
  })

  it('someone who opened a share link loads and re-shares with the same token', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: false }))
    renderAt('/recipe/r1?s=fromlink')
    await waitFor(() => expect(mockGetRecipe).toHaveBeenCalledWith('r1', 'fromlink'))
    expect(await share()).toBe(`${window.location.origin}/recipe/r1?s=fromlink`)
  })

  it("puts an editor's share token in the address bar without refetching", async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: true, shareToken: 'tok123' }))
    renderAt('/recipe/r1')
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/recipe/r1?s=tok123'))
    expect(mockGetRecipe).toHaveBeenCalledTimes(1)
  })

  it('leaves the address bar alone for public recipes', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ isPublic: true, canEdit: true, shareToken: 'tok123' }))
    renderAt('/recipe/r1')
    await screen.findByRole('button', { name: 'Share recipe' })
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/recipe\/r1$/)
  })

  it('confirms the copy with a toast', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: true, shareToken: 'tok123' }))
    renderAt('/recipe/r1')
    await share()
    expect(await screen.findByText('Link copied')).toBeInTheDocument()
  })

  it('on a phone it opens the share sheet with the link', async () => {
    const mockShare = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: mockShare, configurable: true })
    const original = window.matchMedia
    window.matchMedia = ((q: string) => ({ ...original(q), matches: q === '(pointer: coarse)' })) as typeof window.matchMedia
    try {
      mockGetRecipe.mockResolvedValue(recipe({ canEdit: true, shareToken: 'tok123' }))
      renderAt('/recipe/r1')
      await userEvent.click(await screen.findByRole('button', { name: 'Share recipe' }))
      expect(mockShare).toHaveBeenCalledWith(expect.objectContaining({ url: `${window.location.origin}/recipe/r1?s=tok123` }))
      expect(mockWriteText).not.toHaveBeenCalled()
    } finally {
      window.matchMedia = original
    }
  })

  it('copying from a share link sends the token', async () => {
    mockGetRecipe.mockResolvedValue(recipe({ canEdit: false }))
    mockCopyRecipe.mockResolvedValue(recipe({ id: 'copy1' }))
    renderAt('/recipe/r1?s=fromlink')
    await userEvent.click(await screen.findByRole('button', { name: 'Copy recipe' }))
    await waitFor(() => expect(mockCopyRecipe).toHaveBeenCalledWith('r1', { householdId: 'h1', shareToken: 'fromlink' }))
  })
})
