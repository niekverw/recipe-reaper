import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../components/ui/Toast'
import { ConfirmProvider } from '../components/ui/ConfirmDialog'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import { queryKeys } from '../query/keys'
import type { Recipe } from '../services/api'

const { getRecipe, updateRecipe, getCode, route } = vi.hoisted(() => ({
  getRecipe: vi.fn(), updateRecipe: vi.fn(), getCode: vi.fn(), route: { id: 'r1' }
}))
vi.mock('../services/api', () => ({
  apiService: { getRecipe, updateRecipe, getAllTags: vi.fn().mockResolvedValue([]), constructImageUrl: (u: string) => u }
}))
vi.mock('../services/friendsApi', async () => ({
  ...(await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')),
  friendsApi: { getCode }
}))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, household: { id: 'h1', name: 'H' } }) }))
vi.mock('react-router-dom', async () => ({ ...(await vi.importActual('react-router-dom')), useParams: () => ({ id: route.id }) }))

const recipe = (id: string, name: string, o: Partial<Recipe> = {}): Recipe => ({
  id, name, description: 'Warm', prepTimeMinutes: 10, servings: 4, ingredients: ['1 onion'],
  instructions: ['Cook'], visibility: 'household', createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', canEdit: true, ...o
})

function mount(client: QueryClient) {
  const ui = () => (
    <QueryClientProvider client={client}><ToastProvider><ConfirmProvider>
      <MemoryRouter><RecipeDetailPage /></MemoryRouter>
    </ConfirmProvider></ToastProvider></QueryClientProvider>
  )
  const r = render(ui())
  return { ...r, again: () => r.rerender(ui()) }
}

describe('recipe detail: late responses and cached friend code', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    route.id = 'r1'
    getRecipe.mockImplementation(async (id: string) => (id === 'r1' ? recipe('r1', 'Soup', { tags: ['Dinner'] }) : recipe('r2', 'Cake')))
  })

  it('ignores an update response for a recipe that is no longer open', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = mount(client)
    await screen.findByRole('heading', { level: 1, name: 'Soup' })
    let finish: (r: Recipe) => void = () => {}
    updateRecipe.mockReturnValue(new Promise<Recipe>(r => { finish = r }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove tag: Dinner' }))
    await waitFor(() => expect(updateRecipe).toHaveBeenCalled())

    route.id = 'r2'
    view.again()
    await screen.findByRole('heading', { level: 1, name: 'Cake' })
    finish(recipe('r1', 'Soup', { tags: [] }))
    await new Promise(r => setTimeout(r, 50))
    expect(screen.getByRole('heading', { level: 1, name: 'Cake' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Soup' })).not.toBeInTheDocument()
  })

  it('does not keep a cached friend code forever', async () => {
    // A code cached a while ago (older than the default stale time) is fetched again when the page opens
    getRecipe.mockResolvedValue(recipe('r1', 'Soup', { visibility: 'friends' as Recipe['visibility'] }))
    getCode.mockResolvedValue({ code: 'NEW', link: 'x' })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } })
    client.setQueryData(queryKeys.friendCode, { code: 'OLD', link: 'y' }, { updatedAt: Date.now() - 10 * 60_000 })
    mount(client)
    await screen.findByRole('heading', { level: 1, name: 'Soup' })
    await waitFor(() => expect(getCode).toHaveBeenCalled())
  })
})
