import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { RecipeComments } from '../components/recipes/RecipeComments'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import SocialPage from '../pages/SocialPage/SocialPage'
import type { Recipe, RecipeComment } from '../services/api'

const api = vi.hoisted(() => ({
  getRecipe: vi.fn(), getComments: vi.fn(), addComment: vi.fn(), deleteComment: vi.fn(), getRecipesPage: vi.fn()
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

const comment = (over: Partial<RecipeComment> = {}): RecipeComment => ({
  id: 'c1', username: 'sam', body: 'Lovely', createdAt: new Date().toISOString(), canDelete: false, ...over
})
const withPhoto = (id: string, username: string, over: Partial<RecipeComment> = {}) =>
  comment({ id, username, body: '', imageUrl: `/api/comments/${id}/image`, ...over })

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Soup', description: 'd', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], visibility: 'friends',
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', canEdit: false, ...over
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
  api.getComments.mockResolvedValue([])
})

describe('composer', () => {
  const open = async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/recipe/r1#comments']}>
        <Routes><Route path="/recipe/:id" element={
          <RecipeComments recipeId="r1" canComment commentCount={0} own visibility="friends" onCountChange={() => {}} offline={false} />
        } /></Routes>
      </MemoryRouter>
    )
    await screen.findByLabelText('Write a comment')
  }
  const file = new File(['x'], 'dish.png', { type: 'image/png' })
  const pick = (f = file) => fireEvent.change(screen.getByLabelText('Choose a photo'), { target: { files: [f] } })

  it('shows a preview with a remove button, and posting needs text or a photo', async () => {
    await open()
    const post = screen.getByRole('button', { name: 'Post' })
    expect(post).toBeDisabled()
    expect(screen.getByLabelText('Choose a photo')).toHaveAttribute('accept', 'image/*')
    expect(screen.getByLabelText('Choose a photo')).not.toHaveAttribute('capture')
    pick()
    expect(await screen.findByAltText('Photo to post')).toHaveAttribute('src', 'blob:preview')
    expect(post).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Remove photo' }))
    expect(screen.queryByAltText('Photo to post')).not.toBeInTheDocument()
    expect(post).toBeDisabled()
  })

  it('posts a photo without text, then clears the preview and shows the thumbnail', async () => {
    api.addComment.mockResolvedValue(withPhoto('n1', 'me', { canDelete: true }))
    await open()
    pick()
    await userEvent.click(screen.getByRole('button', { name: 'Post' }))
    await waitFor(() => expect(api.addComment).toHaveBeenCalledWith('r1', '', file))
    const thumb = await screen.findByAltText('Photo by @me')
    expect(thumb).toHaveAttribute('src', '/api/comments/n1/image')
    expect(thumb).toHaveAttribute('loading', 'lazy')
    expect(screen.queryByAltText('Photo to post')).not.toBeInTheDocument()
  })

  it('a thumbnail opens full screen and closes again', async () => {
    api.getComments.mockResolvedValue([withPhoto('p1', 'ann', { displayName: 'Anna' })])
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'View photo' }))
    const box = await screen.findByRole('dialog', { name: 'Photo by @ann', hidden: true })
    expect(within(box).getByText('@ann (Anna)')).toBeInTheDocument()
    await userEvent.click(within(box).getByRole('button', { name: 'Close photo', hidden: true }))
    expect(screen.queryByRole('dialog', { name: 'Photo by @ann', hidden: true })).not.toBeInTheDocument()
  })
})

describe('feed', () => {
  const NOW = Date.now()
  const ago = (m: number) => new Date(NOW - m * 60_000).toISOString()
  const feedItem = (over: Partial<Recipe> = {}): Recipe => ({
    ...recipe(), tags: [], authorUsername: 'ann', authorHouseholdName: 'The Anns',
    lastActivityType: 'recipe', lastActivityUsername: 'ann', lastActivityAt: ago(120), commentCount: 0, latestComments: [], ...over
  } as Recipe)
  const renderFeed = () => renderWithProviders(
    <MemoryRouter initialEntries={['/social']}><Routes><Route path="/social" element={<SocialPage />} /></Routes></MemoryRouter>
  )
  beforeEach(() => {
    friends.list.mockResolvedValue({ friends: [{ id: 'f', householdId: 'h2', householdName: 'The Anns', members: [{ username: 'ann' }], since: 'x' }], incoming: [], outgoing: [] })
    friends.getCode.mockResolvedValue({ code: 'abc', link: 'x' })
  })

  it('shows a photo post: "added a photo", the large photo, the text and the recipe line', async () => {
    const photo = { commentId: 'p1', username: 'bob', displayName: 'Bobby', body: 'Made this tonight', imageUrl: '/api/comments/p1/image', createdAt: ago(5) }
    api.getRecipesPage.mockResolvedValue({
      total: 1,
      recipes: [feedItem({
        lastActivityType: 'comment_photo', lastActivityUsername: 'bob', lastActivityAt: ago(5), commentCount: 2, latestPhoto: photo,
        latestComments: [
          { id: 'c0', username: 'ann', body: 'Nice', createdAt: ago(9) },
          { id: 'p1', username: 'bob', displayName: 'Bobby', body: 'Made this tonight', imageUrl: '/api/comments/p1/image', createdAt: ago(5) }
        ]
      })]
    })
    renderFeed()
    expect(await screen.findByText(/@bob added a photo/)).toBeInTheDocument()
    const img = screen.getByAltText('Photo by @bob')
    expect(img).toHaveAttribute('src', '/api/comments/p1/image')
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(screen.getByText('(Bobby)')).toBeInTheDocument()
    expect(screen.getByText('Made this tonight')).toBeInTheDocument()
    const line = screen.getByRole('link', { name: /Soup · The Anns/ })
    expect(line).toHaveAttribute('href', '/recipe/r1')
    // the photo is not repeated among the latest comments; the other comment stays
    expect(screen.getAllByAltText('Photo by @bob')).toHaveLength(1)
    expect(screen.getByText('Nice')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'View photo' }))
    expect(await screen.findByRole('dialog', { name: 'Photo by @bob', hidden: true })).toBeInTheDocument()
  })

  it('a text comment after a photo is a normal item; its older photo comment gets a small thumbnail', async () => {
    api.getRecipesPage.mockResolvedValue({
      total: 1,
      recipes: [feedItem({
        lastActivityType: 'comment', lastActivityUsername: 'ann', commentCount: 2,
        latestComments: [
          { id: 'p1', username: 'bob', body: '', imageUrl: '/api/comments/p1/image', createdAt: ago(9) },
          { id: 'c2', username: 'ann', body: 'looks great', createdAt: ago(5) }
        ]
      })]
    })
    renderFeed()
    expect(await screen.findByText(/@ann commented/)).toBeInTheDocument()
    expect(screen.queryByText(/added a photo/)).not.toBeInTheDocument()
    expect(screen.getByAltText('Photo by @bob')).toHaveAttribute('src', '/api/comments/p1/image')
  })
})

describe('recipe page photos', () => {
  const renderPage = async (comments: RecipeComment[], over: Partial<Recipe> = {}) => {
    api.getRecipe.mockResolvedValue(recipe({ canComment: true, commentCount: comments.length, ...over }))
    api.getComments.mockResolvedValue(comments)
    renderWithProviders(
      <MemoryRouter initialEntries={['/recipe/r1']}>
        <Routes><Route path="/recipe/:id" element={<RecipeDetailPage />} /></Routes>
      </MemoryRouter>
    )
    await screen.findByRole('heading', { level: 1, name: 'Soup' })
  }

  it('without comment photos the image has no slides, arrows or dots', async () => {
    await renderPage([comment()], { image: '/uploads/a.jpg' })
    expect(screen.getByRole('button', { name: 'View full-size photo' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Photos' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Photo \d of/ })).not.toBeInTheDocument()
  })

  it('adds comment photos after the recipe image, newest first, with captions, dots and arrows', async () => {
    await renderPage(
      [withPhoto('old', 'ann', { displayName: 'Anna' }), comment({ id: 't' }), withPhoto('new', 'bob')],
      { image: '/uploads/a.jpg' }
    )
    const region = await screen.findByRole('group', { name: 'Photos' })
    await waitFor(() => expect(within(region).getAllByRole('img').map(i => i.getAttribute('alt'))).toEqual([
      'Soup image', 'Photo by @bob', 'Photo by @ann'
    ]))
    expect(within(region).getByText('@ann (Anna)')).toBeInTheDocument()
    expect(within(region).getByText('@bob')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Photo \d of 3$/ })).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Previous photo' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Next photo' }))
    expect(screen.getByRole('button', { name: 'Photo 2 of 3' })).toHaveAttribute('aria-current', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Photo 3 of 3' }))
    expect(screen.queryByRole('button', { name: 'Next photo' })).not.toBeInTheDocument()
    fireEvent.keyDown(region, { key: 'ArrowLeft' })
    expect(screen.getByRole('button', { name: 'Photo 2 of 3' })).toHaveAttribute('aria-current', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'View photo by @bob' }))
    expect(await screen.findByRole('dialog', { name: 'Photo by @bob', hidden: true })).toBeInTheDocument()
  })

  it('without a recipe image the first comment photo starts', async () => {
    await renderPage([withPhoto('p', 'ann')])
    const region = await screen.findByRole('group', { name: 'Photos' })
    expect(within(region).getAllByRole('img').map(i => i.getAttribute('alt'))).toEqual(['Photo by @ann'])
    expect(screen.getByRole('button', { name: 'Photo 1 of 1' })).toBeInTheDocument()
  })
})
