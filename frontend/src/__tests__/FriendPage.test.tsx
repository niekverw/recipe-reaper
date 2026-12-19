import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../components/ui/Toast'
import { ConfirmProvider } from '../components/ui/ConfirmDialog'
import { queryKeys } from '../query/keys'
import FriendPage from '../pages/SocialPage/FriendPage'
import { ApiError } from '../offline/errors'

const { recipesMock, unfriendMock, copyMock } = vi.hoisted(() => ({ recipesMock: vi.fn(), unfriendMock: vi.fn(), copyMock: vi.fn() }))

vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { recipes: recipesMock, unfriend: unfriendMock } }
})
vi.mock('../services/api', async () => {
  const actual = await vi.importActual<typeof import('../services/api')>('../services/api')
  return { ...actual, apiService: { ...actual.apiService, copyRecipe: copyMock, constructImageUrl: (u: string) => u } }
})
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, household: { id: 'mine' }, isLoading: false })
}))

function RecipeProbe() {
  return <div>recipe {useParams().id}</div>
}

const recipe = (id: string, name: string) => ({
  id, name, description: 'd', prepTimeMinutes: 5, servings: 2, ingredients: [], instructions: [],
  visibility: 'public', canEdit: false, createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z'
})
const page = (recipes = [recipe('r1', 'Lasagna')]) => ({
  household: { id: 'h2', name: 'The Smiths', members: [{ username: 'ann', displayName: 'Ann' }, { username: 'bob' }] },
  recipes, total: recipes.length
})

function renderPage() {
  return renderWithProviders(
    <MemoryRouter initialEntries={['/social/friends/h2']}>
      <Routes>
        <Route path="/social/friends/:householdId" element={<FriendPage />} />
        <Route path="/social" element={<div>friends tab</div>} />
        <Route path="/recipe/:id" element={<RecipeProbe />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  recipesMock.mockResolvedValue(page())
  unfriendMock.mockResolvedValue({ message: 'ok' })
})

describe('FriendPage', () => {
  it('shows the household, its members and recipes', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'The Smiths' })).toBeInTheDocument()
    expect(screen.getByText('@ann, @bob')).toBeInTheDocument()
    // The only @names are the household's members; the recipe card has none
    expect(screen.getAllByText(/@/)).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Lasagna' })).toHaveAttribute('href', '/recipe/r1')
    expect(recipesMock).toHaveBeenCalledWith('h2', 24, 0)
    expect(screen.getByRole('link', { name: 'Friends' })).toHaveAttribute('href', '/social?tab=friends')
  })

  it('shows a message when they have no recipes', async () => {
    recipesMock.mockResolvedValue(page([]))
    renderPage()
    expect(await screen.findByText("The Smiths hasn't shared any recipes yet.")).toBeInTheDocument()
  })

  it('says so when you are not friends', async () => {
    recipesMock.mockRejectedValue(new ApiError('Not found', 404))
    renderPage()
    expect(await screen.findByText("You're not friends with this household.")).toBeInTheDocument()
  })

  it('shows an error with retry on other failures', async () => {
    recipesMock.mockRejectedValueOnce(new ApiError('Boom', 500)).mockRejectedValueOnce(new ApiError('Boom', 500))
    renderPage()
    expect(await screen.findByText('Boom')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('removes a friend only after confirming', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Friend actions' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remove friend' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel', hidden: true }))
    expect(unfriendMock).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Friend actions' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remove friend' }))
    expect(await screen.findByText('Remove The Smiths as a friend?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove', hidden: true }))
    await waitFor(() => expect(unfriendMock).toHaveBeenCalledWith('h2'))
    expect(await screen.findByText('friends tab')).toBeInTheDocument()
  })

  it('after removing a friend the feed, tags and your (now replaced) friend code are refreshed', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    for (const key of [queryKeys.feed, queryKeys.friendCode, queryKeys.tags('my')]) client.setQueryData(key, 1)
    render(
      <QueryClientProvider client={client}><ToastProvider><ConfirmProvider>
        <MemoryRouter initialEntries={['/social/friends/h2']}>
          <Routes>
            <Route path="/social/friends/:householdId" element={<FriendPage />} />
            <Route path="/social" element={<div>friends tab</div>} />
          </Routes>
        </MemoryRouter>
      </ConfirmProvider></ToastProvider></QueryClientProvider>
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Friend actions' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remove friend' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Remove', hidden: true }))
    expect(await screen.findByText('friends tab')).toBeInTheDocument()
    for (const key of [queryKeys.feed, queryKeys.friendCode, queryKeys.tags('my')]) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true)
    }
  })

  it('ignores a second copy tap while a copy is in flight, and allows one after a failure', async () => {
    let reject!: (e: Error) => void
    copyMock.mockReturnValueOnce(new Promise((_, r) => { reject = r }))
    renderPage()
    const [copyButton] = await screen.findAllByRole('button', { name: 'Save to my recipes' })
    fireEvent.click(copyButton)
    fireEvent.click(copyButton)
    expect(copyMock).toHaveBeenCalledTimes(1)
    reject(new Error('nope'))
    await screen.findByText('nope')
    copyMock.mockResolvedValue({ recipe: { id: 'new1' }, alreadySaved: false })
    fireEvent.click(copyButton)
    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(2))
  })

  it('saving stays on the page and says so', async () => {
    copyMock.mockResolvedValue({ recipe: { id: 'new1' }, alreadySaved: false })
    renderPage()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Save to my recipes' }))[0])
    expect(await screen.findByText('Saved to my recipes')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'The Smiths' })).toBeInTheDocument()
  })

  it('a recipe that is already saved offers "In your recipes", which opens the copy', async () => {
    recipesMock.mockResolvedValue(page([{ ...recipe('r1', 'Lasagna'), savedRecipeId: 'mine1' } as ReturnType<typeof recipe>]))
    renderPage()
    await userEvent.click((await screen.findAllByRole('button', { name: 'In your recipes' }))[0])
    expect(await screen.findByText('recipe mine1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save to my recipes' })).not.toBeInTheDocument()
  })
})
