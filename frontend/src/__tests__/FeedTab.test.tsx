import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { ToastProvider } from '../components/ui/Toast'
import { ConfirmProvider } from '../components/ui/ConfirmDialog'
import { RecipeComments } from '../components/recipes/RecipeComments'
import SocialPage from '../pages/SocialPage/SocialPage'
import type { Recipe } from '../services/api'

const api = vi.hoisted(() => ({
  getRecipesPage: vi.fn(), copyRecipe: vi.fn(), getComments: vi.fn(), addComment: vi.fn(), deleteComment: vi.fn()
}))
const friends = vi.hoisted(() => ({ list: vi.fn(), getCode: vi.fn() }))

vi.mock('../services/api', async () => {
  const actual = await vi.importActual<typeof import('../services/api')>('../services/api')
  return { ...actual, apiService: { ...api, getAllTags: vi.fn().mockResolvedValue([]), constructImageUrl: (u: string) => u } }
})
vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: friends }
})
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', householdId: 'h1', username: 'me' }, household: { id: 'h1' }, isLoading: false })
}))
vi.mock('../contexts/ThemeContext', () => ({ useTheme: () => ({ isDark: false, toggleTheme: vi.fn() }) }))

const NOW = Date.now()
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()

const item = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Soup', description: 'Warm', visibility: 'friends', tags: [], prepTimeMinutes: 5, servings: 2,
  createdAt: ago(300), updatedAt: ago(300), canEdit: false,
  authorUsername: 'ann', authorHouseholdName: 'The Anns',
  lastActivityType: 'recipe', lastActivityUsername: 'ann', lastActivityAt: ago(120),
  commentCount: 0, latestComments: [],
  ...over
}) as Recipe
const cm = (id: string, username: string, body: string) => ({ id, username, body, createdAt: ago(10) })

function Detail() {
  const navigate = useNavigate()
  return (
    <>
      <RecipeComments recipeId="r1" canComment commentCount={0} own visibility="friends" onCountChange={() => {}} offline={false} />
      <button onClick={() => navigate(-1)}>back</button>
    </>
  )
}

function renderFeed(path = '/social', client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } })) {
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider><ConfirmProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/social" element={<SocialPage />} />
            <Route path="/recipe/:id" element={<Detail />} />
          </Routes>
        </MemoryRouter>
      </ConfirmProvider></ToastProvider>
    </QueryClientProvider>
  )
}

// The comments button only shows when the household has a friend
const withFriend = () => friends.list.mockResolvedValue({
  friends: [{ id: 'f', householdId: 'h2', householdName: 'The Anns', members: [{ username: 'ann' }], since: 'x' }], incoming: [], outgoing: []
})

const page = (recipes: Recipe[], total = recipes.length) => ({ recipes, total })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  withFriend()
  friends.getCode.mockResolvedValue({ code: 'abc', link: 'https://x.test/f/abc' })
  api.getRecipesPage.mockResolvedValue(page([]))
  api.getComments.mockResolvedValue([])
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true })
})

describe('Social page tabs', () => {
  it('opens on the Feed, next to a Friends tab', async () => {
    renderFeed()
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Feed', 'Friends'])
    expect(screen.getByRole('tab', { name: 'Feed' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(api.getRecipesPage).toHaveBeenCalledWith({ scope: 'feed', fields: 'summary', limit: 10, offset: 0 }))
  })

  it('switches to Friends and back, and an unknown ?tab= opens the Feed', async () => {
    renderFeed()
    await userEvent.click(screen.getByRole('tab', { name: 'Friends' }))
    expect(await screen.findByRole('heading', { name: 'Add souls' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Friends' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('tab', { name: 'Feed' }))
    expect(await screen.findByText(/It.s quiet. Too quiet/)).toBeInTheDocument()
  })

  it('an unknown ?tab= shows the Feed', async () => {
    renderFeed('/social?tab=nope')
    expect(screen.getByRole('tab', { name: 'Feed' })).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps a pending friend request visible on the Friends tab', async () => {
    friends.list.mockResolvedValue({ friends: [], incoming: [{ id: 'q', householdName: 'A', username: 'a1', createdAt: 'x' }], outgoing: [] })
    renderFeed()
    const tab = await screen.findByRole('tab', { name: /Friends.*1 request/ })
    expect(tab).toHaveTextContent('1')
  })

  it('no badge without requests', async () => {
    renderFeed()
    await screen.findByText(/It.s quiet. Too quiet/)
    expect(screen.getByRole('tab', { name: 'Friends' })).toBeInTheDocument()
  })
})

describe('Feed tab', () => {
  it('without friends it shows the Invite friends state even when your own recipes are in the feed', async () => {
    friends.list.mockResolvedValue({ friends: [], incoming: [], outgoing: [] })
    api.getRecipesPage.mockResolvedValue(page([item({ id: 'own', name: 'My own soup', canEdit: true })]))
    renderFeed()
    expect(await screen.findByText(/It.s quiet. Too quiet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Invite friends' })).toBeInTheDocument()
    expect(screen.queryByText('My own soup')).not.toBeInTheDocument()
  })

  it('shows a loading state, then the empty state with one Invite friends button', async () => {
    renderFeed()
    expect(screen.getByText('Gathering the feed…')).toBeInTheDocument()
    expect(await screen.findByText(/It.s quiet. Too quiet/)).toBeInTheDocument()
    const buttons = screen.getAllByRole('button').filter(b => !b.getAttribute('role'))
    expect(buttons.map(b => b.textContent)).toEqual(['Invite friends'])
    await userEvent.click(buttons[0])
    await waitFor(() => expect(friends.getCode).toHaveBeenCalled())
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('https://x.test/f/abc')))
  })

  it('shows an error with a way to try again', async () => {
    api.getRecipesPage.mockRejectedValueOnce(new Error('Server down'))
    renderFeed()
    expect(await screen.findByText('Server down')).toBeInTheDocument()
    api.getRecipesPage.mockResolvedValue(page([item()]))
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Soup' })).toBeInTheDocument()
  })

  it('says why a recipe is there: added by the author, or commented on', async () => {
    api.getRecipesPage.mockResolvedValue(page([
      item({ id: 'r1', name: 'Soup' }),
      item({ id: 'r2', name: 'Stew', lastActivityType: 'comment', lastActivityUsername: 'bob', lastActivityAt: ago(5), commentCount: 1, latestComments: [cm('c1', 'bob', 'Nice')] })
    ]))
    renderFeed()
    expect(await screen.findByText(/@ann added a recipe · 2 hours ago/)).toBeInTheDocument()
    expect(screen.getByText(/@bob commented · 5 minutes ago/)).toBeInTheDocument()
  })

  it('shows the commenter display name in parentheses when sent', async () => {
    api.getRecipesPage.mockResolvedValue(page([
      item({ commentCount: 2, latestComments: [{ ...cm('c1', 'bob', 'Nice'), displayName: 'Bobby' }, cm('c2', 'cy', 'Fine')] })
    ]))
    renderFeed()
    expect(await screen.findByText(/Nice/, { selector: 'p' })).toHaveTextContent('@bob (Bobby) Nice')
    expect(screen.getByText(/Fine/, { selector: 'p' })).toHaveTextContent(/^@cy Fine/)
  })

  it('shows the card with the author line, and Save to my recipes for a friend\'s recipe', async () => {
    api.getRecipesPage.mockResolvedValue(page([item()]))
    renderFeed()
    expect(await screen.findByRole('link', { name: 'Soup' })).toHaveAttribute('href', '/recipe/r1')
    expect(screen.getByText('@ann · The Anns')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Save to my recipes' }).length).toBeGreaterThan(0)
  })

  it('shows no edit, delete or duplicate actions on your own household\'s recipes', async () => {
    api.getRecipesPage.mockResolvedValue(page([item({ canEdit: true })]))
    renderFeed()
    await screen.findByRole('link', { name: 'Soup' })
    for (const name of ['Edit recipe', 'Delete recipe', 'Duplicate recipe', 'Save to my recipes', 'Edit', 'Delete', 'Duplicate']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })

  it('shows the latest two comments, "View all N comments" above two, and Comment, all linking to #comments', async () => {
    api.getRecipesPage.mockResolvedValue(page([
      item({ commentCount: 5, latestComments: [cm('c4', 'bob', 'Fourth one'), cm('c5', 'cy', 'Fifth one')] })
    ]))
    renderFeed()
    const article = (await screen.findByText('Fifth one')).closest('article') as HTMLElement
    expect(within(article).getByText('Fourth one')).toBeInTheDocument()
    expect(within(article).getByText('@cy')).toBeInTheDocument()
    expect(within(article).getByRole('link', { name: 'View all 5 comments' })).toHaveAttribute('href', '/recipe/r1#comments')
    expect(within(article).getByRole('link', { name: 'Comment' })).toHaveAttribute('href', '/recipe/r1#comments')
    // no comment input in the feed
    expect(within(article).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('has no "View all" with two comments or fewer, but still Comment (also with none)', async () => {
    api.getRecipesPage.mockResolvedValue(page([
      item({ id: 'r1', name: 'Soup', commentCount: 2, latestComments: [cm('c1', 'bob', 'One'), cm('c2', 'cy', 'Two')] }),
      item({ id: 'r2', name: 'Stew' })
    ]))
    renderFeed()
    await screen.findByText('Two')
    expect(screen.queryByRole('link', { name: /View all/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Comment' }).map(a => a.getAttribute('href'))).toEqual(['/recipe/r1#comments', '/recipe/r2#comments'])
  })

  it('renders comment text as text only and shortens it to two lines', async () => {
    api.getRecipesPage.mockResolvedValue(page([
      item({ commentCount: 1, latestComments: [cm('c1', 'bob', '<img src=x onerror=alert(1)><b>bold</b>')] })
    ]))
    renderFeed()
    const text = await screen.findByText(/<img src=x/)
    expect(text.tagName).toBe('P')
    expect(text).toHaveClass('line-clamp-2')
    expect(text.querySelector('img, b')).toBeNull()
  })

  it('draws the custom emoji in feed comments at text size, and the two-line shortening stays', async () => {
    api.getRecipesPage.mockResolvedValue(page([
      item({ commentCount: 1, latestComments: [cm('c1', 'bob', '\u{1F480}\u{1F480} so good :) \u{1F9C2}')] })
    ]))
    renderFeed()
    const salt = await screen.findByRole('img', { name: 'Needs salt' })
    const text = salt.closest('p')!
    expect(text).toHaveClass('line-clamp-2')
    expect(screen.getAllByRole('img', { name: 'So good I died' })).toHaveLength(2)
    expect(screen.getByRole('img', { name: 'Smile' })).toBeInTheDocument()
    for (const img of screen.getAllByRole('img')) expect(img).not.toHaveClass('size-8')
  })

  it('loads the next page and does not show a recipe twice', async () => {
    api.getRecipesPage
      .mockResolvedValueOnce(page([item({ id: 'r1', name: 'Soup' })], 2))
      .mockResolvedValueOnce(page([item({ id: 'r1', name: 'Soup' }), item({ id: 'r2', name: 'Stew' })], 2))
    const observers: IntersectionObserverCallback[] = []
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: IntersectionObserverCallback) { observers.push(cb) }
      observe() {} disconnect() {} unobserve() {}
    })
    renderFeed()
    await screen.findByRole('link', { name: 'Soup' })
    observers[observers.length - 1]([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    expect(await screen.findByRole('link', { name: 'Stew' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Soup' })).toHaveLength(1)
    expect(api.getRecipesPage).toHaveBeenLastCalledWith({ scope: 'feed', fields: 'summary', limit: 10, offset: 1 })
  })

  it('Back returns to the feed at the same scroll position', async () => {
    api.getRecipesPage.mockResolvedValue(page([item()]))
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true })
    renderFeed()
    await userEvent.click(await screen.findByRole('link', { name: 'Soup' }))
    await userEvent.click(await screen.findByRole('button', { name: 'back' }))
    expect(await screen.findByRole('link', { name: 'Soup' })).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledWith(0, 640)
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  })

  it('after posting a comment, the feed shows it when you go back', async () => {
    withFriend()
    api.getRecipesPage
      .mockResolvedValueOnce(page([item()]))
      .mockResolvedValue(page([item({ lastActivityType: 'comment', lastActivityUsername: 'me', commentCount: 1, latestComments: [cm('n1', 'me', 'Made it, great')] })]))
    api.addComment.mockResolvedValue({ id: 'n1', username: 'me', displayName: 'Me', body: 'Made it, great', createdAt: ago(0), canDelete: true })
    renderFeed()
    await screen.findByRole('link', { name: 'Soup' })
    expect(screen.queryByText('Made it, great')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Comment' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Comments/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Comments' })
    await userEvent.type(within(dialog).getByLabelText('Write a comment'), 'Made it, great')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Post' }))
    await within(dialog).findByText('Made it, great')
    await userEvent.click(screen.getByRole('button', { name: 'back', hidden: true }))
    expect(await screen.findByText(/@me commented/)).toBeInTheDocument()
    expect(await screen.findByText('Made it, great')).toBeInTheDocument()
  })

  it('after deleting a comment, the feed refreshes too', async () => {
    withFriend()
    api.getRecipesPage.mockResolvedValueOnce(page([item({ commentCount: 1, latestComments: [cm('n1', 'me', 'Oops')] })]))
      .mockResolvedValue(page([item()]))
    api.getComments.mockResolvedValue([{ id: 'n1', username: 'me', displayName: 'Me', body: 'Oops', createdAt: ago(1), canDelete: true }])
    api.deleteComment.mockResolvedValue(undefined)
    renderFeed()
    await screen.findByText('Oops')
    await userEvent.click(screen.getByRole('link', { name: 'Comment' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Comments/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Comments' })
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Comment actions' }))
    await userEvent.click(within(dialog).getByRole('menuitem', { name: 'Delete' }))
    await waitFor(() => expect(api.deleteComment).toHaveBeenCalledWith('n1'))
    await userEvent.click(screen.getByRole('button', { name: 'back', hidden: true }))
    await screen.findByRole('link', { name: 'Soup' })
    await waitFor(() => expect(screen.queryByText('Oops')).not.toBeInTheDocument())
  })
})
