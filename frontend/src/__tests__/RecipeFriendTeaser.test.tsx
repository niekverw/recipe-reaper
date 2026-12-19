import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import { ApiError, NetworkError } from '../offline/errors'

const { mockGetRecipe, previewMock, connectMock, authState } = vi.hoisted(() => ({
  mockGetRecipe: vi.fn(), previewMock: vi.fn(), connectMock: vi.fn(),
  authState: { user: null as null | { id: string } }
}))

vi.mock('../services/api', () => ({
  apiService: { getRecipe: mockGetRecipe, constructImageUrl: (url: string) => url, getAllTags: vi.fn().mockResolvedValue([]) }
}))
vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { previewLink: previewMock, connectByLink: connectMock, getCode: vi.fn() } }
})
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, household: null, isLoading: false, refreshUser: vi.fn() })
}))
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useParams: () => ({ id: 'r1' }) }
})

const recipe = {
  id: 'r1', name: 'Secret Lasagna', description: 'd', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], visibility: 'friends',
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z'
}
const preview = (relationship: string | null) => ({ household: { name: 'The Smiths', members: [{ username: 'ann' }] }, relationship })

function Where() {
  const l = useLocation()
  return <div data-testid="where">{l.pathname + l.search}</div>
}
const renderAt = (path: string) =>
  renderWithProviders(<MemoryRouter initialEntries={[path]}><RecipeDetailPage /><Where /></MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  authState.user = null
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  // the server's teaser signal: a Friends recipe opened with its owner's current friend link
  mockGetRecipe.mockRejectedValue(new ApiError('Recipe not found', 404, 'FRIEND_SHARED'))
  previewMock.mockResolvedValue(preview(null))
})

describe('Friends recipe opened by someone who is not a friend', () => {
  it('signed out: shows who shared it and asks to sign up, never the recipe', async () => {
    renderAt('/recipe/r1?f=abc')
    expect(await screen.findByText(/shared a recipe with you/)).toBeInTheDocument()
    expect(screen.getByText(/Sign up to see it/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '@ann · The Smiths' })).toBeInTheDocument()
    expect(screen.queryByText('Secret Lasagna')).not.toBeInTheDocument()
    expect(screen.queryByText('Recipe Not Found')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Sign up or sign in' }))
    expect(JSON.parse(sessionStorage.getItem('pendingFriendLink')!)).toMatchObject({ code: 'abc', returnTo: '/recipe/r1?f=abc' })
    expect(screen.getByTestId('where')).toHaveTextContent('/login')
  })

  it('signed in: becoming friends loads the recipe', async () => {
    authState.user = { id: 'u1' }
    connectMock.mockResolvedValue({ friend: { householdId: 'h', householdName: 'The Smiths', members: [] } })
    renderAt('/recipe/r1?f=abc')
    expect(await screen.findByText(/Become friends to see it/)).toBeInTheDocument()
    expect(mockGetRecipe).toHaveBeenCalledTimes(1)

    // after the friendship exists the same recipe request succeeds
    mockGetRecipe.mockResolvedValue(recipe)
    await userEvent.click(screen.getByRole('button', { name: 'Become friends' }))
    expect(connectMock).toHaveBeenCalledWith('abc')
    expect(await screen.findByRole('heading', { name: 'Secret Lasagna' })).toBeInTheDocument()
    expect(mockGetRecipe).toHaveBeenCalledTimes(2)
  })

  it('sends the friend code with the recipe request', async () => {
    renderAt('/recipe/r1?f=abc')
    await screen.findByText(/shared a recipe with you/)
    expect(mockGetRecipe).toHaveBeenCalledWith('r1', undefined, 'abc')
  })

  it.each([
    ['a Private recipe', 404],
    ['a missing recipe', 404],
    ['a recipe the visitor may not open', 403]
  ])('shows Recipe Not Found, never the teaser, for %s behind a valid friend link (no server signal)', async (_n, status) => {
    mockGetRecipe.mockRejectedValue(new ApiError('Recipe not found', status))
    renderAt('/recipe/r1?f=abc')
    expect(await screen.findByText('Recipe Not Found')).toBeInTheDocument()
    expect(screen.queryByText(/shared a recipe with you/)).not.toBeInTheDocument()
    expect(previewMock).not.toHaveBeenCalled()
  })

  it.each([
    ['no friend link', '/recipe/r1'],
    ['a friend link that does not exist', '/recipe/r1?f=bad']
  ])('shows Recipe Not Found with %s', async (_n, path) => {
    mockGetRecipe.mockRejectedValue(new ApiError('Recipe not found', 404))
    previewMock.mockRejectedValue(new ApiError('Not found', 404))
    renderAt(path)
    expect(await screen.findByText('Recipe Not Found')).toBeInTheDocument()
    expect(screen.queryByText(/shared a recipe with you/)).not.toBeInTheDocument()
  })

  it.each(['own', 'friends'])('shows Recipe Not Found when the visitor already belongs to that household (%s)', async (relationship) => {
    authState.user = { id: 'u1' }
    previewMock.mockResolvedValue(preview(relationship))
    renderAt('/recipe/r1?f=abc')
    expect(await screen.findByText('Recipe Not Found')).toBeInTheDocument()
  })

  it('a network failure is not a teaser', async () => {
    mockGetRecipe.mockRejectedValue(new NetworkError())
    renderAt('/recipe/r1?f=abc')
    await waitFor(() => expect(screen.queryByText('Loading recipe...')).not.toBeInTheDocument())
    expect(screen.queryByText(/shared a recipe with you/)).not.toBeInTheDocument()
    expect(previewMock).not.toHaveBeenCalled()
  })
})
