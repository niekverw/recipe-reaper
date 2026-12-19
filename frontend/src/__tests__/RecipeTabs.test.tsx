import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import RecipesPage from '../pages/RecipesPage'
import Navigation from '../components/Navigation'

const s = vi.hoisted(() => ({
  user: { id: 'u1' } as { id: string } | null,
  friends: [] as unknown[],
  recipes: [] as unknown[],
  useRecipes: vi.fn()
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: s.user, household: { id: 'h1' }, isLoading: false, refreshUser: vi.fn() })
}))
vi.mock('../contexts/ThemeContext', () => ({ useTheme: () => ({ isDark: false, toggleTheme: vi.fn() }) }))
vi.mock('../hooks/useFriends', () => ({
  useFriends: () => ({ data: { friends: s.friends, incoming: [], outgoing: [] } })
}))
vi.mock('../hooks/useRecipes', () => ({
  useRecipes: (params: unknown) => {
    s.useRecipes(params)
    return {
      recipes: s.recipes, total: s.recipes.length, isLoading: false, isFetchingNextPage: false, hasNextPage: false,
      isFetchNextPageError: false, fetchNextPage: vi.fn(), error: null, refetch: vi.fn()
    }
  },
  useAvailableTags: () => []
}))

const tile = (over = {}) => ({
  id: 'r1', name: 'Soup', description: 'd', visibility: 'friends', tags: [], prepTimeMinutes: 5, servings: 2,
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', canEdit: false, ...over
})

function Where() {
  const l = useLocation()
  return <div data-testid="where">{l.pathname + l.search}</div>
}
const renderAt = (path: string) => renderWithProviders(
  <MemoryRouter initialEntries={[path]}><Navigation /><RecipesPage /><Where /></MemoryRouter>
)
const lastParams = () => s.useRecipes.mock.calls[s.useRecipes.mock.calls.length - 1][0]
const lastScope = () => lastParams().scope

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  s.user = { id: 'u1' }
  s.friends = []
  s.recipes = []
})

describe('recipe tabs', () => {
  it('starts on Recipes, with Public after it and no Friends tab without friends', () => {
    renderAt('/')
    const tabs = screen.getAllByRole('tab').map(t => t.textContent)
    expect(tabs).toEqual(['Recipes', 'Public'])
    expect(screen.getByRole('tab', { name: 'Recipes' })).toHaveAttribute('aria-selected', 'true')
    expect(lastScope()).toBe('my')
  })

  it('shows the Friends tab once there is a friend, and it loads the friends scope', async () => {
    s.friends = [{ id: 'h2' }]
    renderAt('/')
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Recipes', 'Friends', 'Public'])
    await userEvent.click(screen.getByRole('tab', { name: 'Friends' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/?scope=friends')
    expect(lastScope()).toBe('friends')
    expect(screen.getByRole('tab', { name: 'Friends' })).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps tags and search when switching tabs', async () => {
    s.friends = [{ id: 'h2' }]
    renderAt('/?tag=Dinner')
    await userEvent.type(screen.getByRole('searchbox'), 'soup')
    await userEvent.click(screen.getByRole('tab', { name: 'Public' }))
    expect(screen.getByTestId('where').textContent).toMatch(/scope=public/)
    expect(screen.getByTestId('where').textContent).toMatch(/tag=Dinner/)
    expect(lastParams()).toMatchObject({ scope: 'public', tags: ['Dinner'], search: 'soup' })
  })

  it('treats the old scope=all and unknown scopes as Recipes; signed-out visitors only see public, without tabs', () => {
    const { unmount } = renderAt('/?scope=all')
    expect(lastScope()).toBe('my')
    unmount()
    s.user = null
    renderAt('/?scope=friends')
    expect(lastScope()).toBe('public')
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('"Created by me" exists on Recipes only', async () => {
    s.friends = [{ id: 'h2' }]
    renderAt('/')
    await userEvent.click(screen.getByRole('button', { name: 'Created by me' }))
    expect(lastParams().mine).toBe(true)
    await userEvent.click(screen.getByRole('tab', { name: 'Public' }))
    expect(screen.queryByRole('button', { name: 'Created by me' })).not.toBeInTheDocument()
    expect(lastParams().mine).toBe(false)
  })

  it('shows no username on Friends tiles', () => {
    s.friends = [{ id: 'h2' }]
    s.recipes = [tile()]
    renderAt('/?scope=friends')
    expect(screen.getByRole('link', { name: 'Soup' })).toBeInTheDocument()
    expect(screen.queryByText(/@/)).not.toBeInTheDocument()
  })

  it('the Recipes link in the navigation stays highlighted on every tab', () => {
    renderAt('/?scope=public&tag=x')
    expect(screen.getByRole('link', { name: 'Recipes' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('recipe tab empty states', () => {
  it('Recipes: add a recipe', () => {
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Add recipe' })).toBeInTheDocument()
  })

  it('Recipes, no matches: offers to search friends and public', async () => {
    s.friends = [{ id: 'h2' }]
    renderAt('/?tag=Dinner')
    expect(screen.getByText('No matches in your recipes.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: "Search friends' recipes" }))
    expect(lastScope()).toBe('friends')
    expect(screen.getByTestId('where').textContent).toMatch(/tag=Dinner/)
  })

  it('Recipes, no matches without friends: no friends button', () => {
    renderAt('/?tag=Dinner')
    expect(screen.queryByRole('button', { name: "Search friends' recipes" })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search public recipes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument()
  })

  it('Friends: without friends it points to Find friends; with friends it says nothing is shared yet', () => {
    const { unmount } = renderAt('/?scope=friends')
    expect(screen.getByText('Add friends to see their recipes here.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Find friends' })).toHaveAttribute('href', '/social?tab=friends')
    unmount()
    s.friends = [{ id: 'h2' }]
    renderAt('/?scope=friends')
    expect(screen.getByText("Your friends haven't shared any recipes yet.")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Find friends' })).not.toBeInTheDocument()
  })

  it('Public: nothing from others yet', () => {
    renderAt('/?scope=public')
    expect(screen.getByText('No public recipes from others yet.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add recipe' })).not.toBeInTheDocument()
  })
})
