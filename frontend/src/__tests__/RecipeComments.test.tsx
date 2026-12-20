import { useState } from 'react'
import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { RecipeComments } from '../components/recipes/RecipeComments'
import RecipeDetailPage from '../pages/RecipeDetailPage'
import type { Recipe, RecipeComment, Visibility } from '../services/api'

const { getRecipe, getComments, addComment, deleteComment } = vi.hoisted(() => ({
  getRecipe: vi.fn(),
  getComments: vi.fn(),
  addComment: vi.fn(),
  deleteComment: vi.fn()
}))

vi.mock('../services/api', () => ({
  apiService: {
    getRecipe, getComments, addComment, deleteComment,
    getAllTags: vi.fn().mockResolvedValue([]),
    constructImageUrl: (url: string) => url
  }
}))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, household: { id: 'h1' }, isLoading: false })
}))

const comment = (over: Partial<RecipeComment> = {}): RecipeComment => ({
  id: 'c1', username: 'sam', displayName: 'Sam', body: 'Lovely', createdAt: new Date().toISOString(), canDelete: false, ...over
})

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Soup', description: 'd', prepTimeMinutes: 5, servings: 2,
  ingredients: ['1 cup flour'], instructions: ['mix'], visibility: 'friends',
  createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', canEdit: false, ...over
})

function Where() {
  const { pathname, hash } = useLocation()
  return <div data-testid="where">{pathname + hash}</div>
}

/** The comments button inside the same sort of toolbar as the detail page, with a count kept like the page does */
function Harness({ canComment = true, count = 0, offline = false, own = true, visibility = 'friends' }: { canComment?: boolean; count?: number; offline?: boolean; own?: boolean; visibility?: Visibility }) {
  const [n, setN] = useState(count)
  const navigate = useNavigate()
  return (
    <>
      <RecipeComments recipeId="r1" canComment={canComment} commentCount={n} own={own} visibility={visibility} onCountChange={setN} offline={offline} />
      <button onClick={() => navigate(-1)}>back</button>
      <Where />
    </>
  )
}

const renderAt = (entry: string, props: Parameters<typeof Harness>[0] = {}) =>
  renderWithProviders(
    <MemoryRouter initialEntries={['/start', entry]} initialIndex={1}>
      <Routes>
        <Route path="/recipe/:id" element={<Harness {...props} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  )

describe('comments icon visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getComments.mockResolvedValue([])
  })

  it('shows with the count in its accessible label when there are comments', () => {
    renderAt('/recipe/r1', { count: 3 })
    const button = screen.getByRole('button', { name: 'Comments (3)' })
    expect(button).toHaveTextContent('3')
  })

  it('shows without a count on an own household recipe with no comments (and no friends needed)', () => {
    renderAt('/recipe/r1')
    const button = screen.getByRole('button', { name: 'Comments' })
    expect(button).not.toHaveTextContent(/\d/)
  })

  it("shows without a count on a friend's recipe with no comments", () => {
    renderAt('/recipe/r1', { own: false })
    expect(screen.getByRole('button', { name: 'Comments' })).toBeInTheDocument()
  })

  it('is hidden for people who may not comment, even with friends and comments', () => {
    renderAt('/recipe/r1', { canComment: false, count: 2 })
    expect(screen.queryByRole('button', { name: /^Comments/ })).not.toBeInTheDocument()
  })

  it('is hidden offline, also on an own household recipe without comments', () => {
    renderAt('/recipe/r1', { offline: true })
    expect(screen.queryByRole('button', { name: /^Comments/ })).not.toBeInTheDocument()
  })

  it('is hidden offline with comments', () => {
    renderAt('/recipe/r1', { count: 2, offline: true })
    expect(screen.queryByRole('button', { name: /^Comments/ })).not.toBeInTheDocument()
  })
})

describe('comments modal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getComments.mockResolvedValue([])
  })

  const openModal = async (props: Parameters<typeof Harness>[0] = {}) => {
    renderAt('/recipe/r1', props)
    await userEvent.click(screen.getByRole('button', { name: /^Comments/ }))
    return screen.findByRole('dialog', { name: 'Comments' })
  }

  it('shows a loading state, then the comments oldest first with @username and text', async () => {
    let resolve!: (c: RecipeComment[]) => void
    getComments.mockReturnValue(new Promise<RecipeComment[]>(r => { resolve = r }))
    const dialog = await openModal({ count: 2 })
    expect(within(dialog).getByText('Loading comments...')).toBeInTheDocument()
    resolve([
      comment({ id: 'a', username: 'ann', body: 'first' }),
      comment({ id: 'b', username: 'bob', body: 'second' })
    ])
    expect(await within(dialog).findByText('@ann')).toBeInTheDocument()
    const items = within(dialog).getAllByRole('listitem').map(li => li.textContent)
    expect(items[0]).toContain('@ann')
    expect(items[0]).toContain('first')
    expect(items[1]).toContain('@bob')
    expect(getComments).toHaveBeenCalledWith('r1')
  })

  it('shows the display name in parentheses only when sent and different from the username', async () => {
    getComments.mockResolvedValue([
      comment({ id: 'a', username: 'ann', displayName: 'Anna', body: 'first' }),
      comment({ id: 'b', username: 'bob', displayName: undefined, body: 'second' }),
      comment({ id: 'c', username: 'cy', displayName: 'CY', body: 'third' })
    ])
    const dialog = await openModal({ count: 3 })
    expect(await within(dialog).findByText('@ann')).toBeInTheDocument()
    const items = within(dialog).getAllByRole('listitem').map(li => li.textContent)
    expect(items[0]).toContain('@ann (Anna)')
    expect(items[1]).not.toContain('(')
    expect(items[2]).not.toContain('(')
  })

  it.each([
    ['Household recipe of your own household', { own: true, visibility: 'household' as Visibility }, 'Only your household can see this'],
    ['Friends recipe of your own household', { own: true, visibility: 'friends' as Visibility }, 'Your household and friends can see this'],
    ['Public recipe of your own household', { own: true, visibility: 'public' as Visibility }, 'Your household and friends can see this'],
    ["a friend's Friends recipe", { own: false, visibility: 'friends' as Visibility }, "Only this recipe's household and its friends can see this"],
    ["a friend's Public recipe", { own: false, visibility: 'public' as Visibility }, "Only this recipe's household and its friends can see this"]
  ])('says who can see the comments: %s', async (_name, props, text) => {
    const dialog = await openModal(props)
    expect(within(dialog).getByText(text)).toBeInTheDocument()
    // Only one such line
    expect(within(dialog).getAllByText(/can see this/)).toHaveLength(1)
  })

  it('has a placeholder and empty state that fit notes too', async () => {
    const dialog = await openModal()
    expect(await within(dialog).findByText('No comments or notes yet.')).toBeInTheDocument()
    expect(within(dialog).getByPlaceholderText('Write a comment or note')).toBeInTheDocument()
  })

  it('shows an empty state', async () => {
    const dialog = await openModal()
    expect(await within(dialog).findByText('No comments or notes yet.')).toBeInTheDocument()
  })

  it('shows a load error with a way to try again', async () => {
    getComments.mockRejectedValueOnce(new Error('Could not load')).mockResolvedValueOnce([comment({ body: 'back again' })])
    const dialog = await openModal()
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not load')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Try again' }))
    expect(await within(dialog).findByText('back again')).toBeInTheDocument()
  })

  it('renders HTML in a comment as plain text', async () => {
    getComments.mockResolvedValue([comment({ body: '<img src=x onerror=alert(1)> <b>hi</b>' })])
    const dialog = await openModal({ count: 1 })
    expect(await within(dialog).findByText('<img src=x onerror=alert(1)> <b>hi</b>')).toBeInTheDocument()
    expect(dialog.querySelector('img, b')).toBeNull()
  })

  it('posts a comment, adds it to the list, clears the box and updates the count', async () => {
    addComment.mockResolvedValue(comment({ id: 'new', username: 'me', body: 'Yum', canDelete: true }))
    const dialog = await openModal()
    await within(dialog).findByText('No comments or notes yet.')
    await userEvent.type(within(dialog).getByLabelText('Write a comment'), '  Yum  ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Post' }))
    expect(addComment).toHaveBeenCalledWith('r1', 'Yum')
    expect(await within(dialog).findByText('Yum')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Write a comment')).toHaveValue('')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Comments (1)', hidden: true })).toBeInTheDocument())
  })

  it('keeps the typed text when posting fails, and says why', async () => {
    addComment.mockRejectedValue(new Error('A comment must be between 1 and 1000 characters'))
    const dialog = await openModal()
    await within(dialog).findByText('No comments or notes yet.')
    await userEvent.type(within(dialog).getByLabelText('Write a comment'), 'my words')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Post' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('between 1 and 1000')
    expect(within(dialog).getByLabelText('Write a comment')).toHaveValue('my words')
    expect(within(dialog).getByRole('button', { name: 'Post' })).toBeEnabled()
  })

  it('does not post twice on a double submit', async () => {
    let resolve!: (c: RecipeComment) => void
    addComment.mockReturnValue(new Promise<RecipeComment>(r => { resolve = r }))
    const dialog = await openModal()
    await within(dialog).findByText('No comments or notes yet.')
    await userEvent.type(within(dialog).getByLabelText('Write a comment'), 'once')
    const form = within(dialog).getByLabelText('Write a comment').closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Post' }))
    expect(addComment).toHaveBeenCalledTimes(1)
    resolve(comment({ body: 'once' }))
    expect(await within(dialog).findByText('once')).toBeInTheDocument()
  })

  it('does not post an empty or blank comment', async () => {
    const dialog = await openModal()
    await within(dialog).findByText('No comments or notes yet.')
    expect(within(dialog).getByRole('button', { name: 'Post' })).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('Write a comment'), '   ')
    fireEvent.submit(within(dialog).getByLabelText('Write a comment').closest('form')!)
    expect(addComment).not.toHaveBeenCalled()
  })

  it('offers Delete only where allowed, and deletes', async () => {
    getComments.mockResolvedValue([
      comment({ id: 'a', body: 'not mine', canDelete: false }),
      comment({ id: 'b', body: 'mine', canDelete: true })
    ])
    deleteComment.mockResolvedValue(undefined)
    const dialog = await openModal({ count: 2 })
    await within(dialog).findByText('mine')
    const menus = within(dialog).getAllByRole('button', { name: 'Comment actions' })
    expect(menus).toHaveLength(1)
    await userEvent.click(menus[0])
    await userEvent.click(within(dialog).getByRole('menuitem', { name: 'Delete' }))
    expect(deleteComment).toHaveBeenCalledWith('b')
    await waitFor(() => expect(within(dialog).queryByText('mine')).not.toBeInTheDocument())
    expect(within(dialog).getByText('not mine')).toBeInTheDocument()
  })

  it('shows an error and keeps the comment when deleting fails', async () => {
    getComments.mockResolvedValue([comment({ id: 'b', body: 'mine', canDelete: true })])
    deleteComment.mockRejectedValue(new Error('Nope'))
    const dialog = await openModal({ count: 1 })
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Comment actions' }))
    await userEvent.click(within(dialog).getByRole('menuitem', { name: 'Delete' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Nope')
    expect(within(dialog).getByText('mine')).toBeInTheDocument()
  })

  it('Escape closes the menu first and the dialog afterwards, then focus returns to the icon', async () => {
    getComments.mockResolvedValue([comment({ canDelete: true })])
    const dialog = await openModal({ count: 1 })
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Comment actions' }))
    expect(within(dialog).getByRole('menu')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(within(dialog).queryByRole('menu')).not.toBeInTheDocument()
    expect(dialog).toHaveAttribute('open')
    // the browser fires "cancel" on the dialog for Escape
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Comments' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Comments (1)' })).toHaveFocus()
  })

  it('with a mouse, opening puts the focus in the text box, not on the close button', async () => {
    const real = window.matchMedia
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(pointer: fine)' })) as typeof window.matchMedia
    try {
      const dialog = await openModal()
      expect(within(dialog).getByLabelText('Write a comment')).toHaveFocus()
    } finally {
      window.matchMedia = real
    }
  })

  it('on a touch screen, opening focuses the sheet itself (no keyboard, no ring on the close button)', async () => {
    const dialog = await openModal()
    expect(within(dialog).getByRole('button', { name: 'Close comments' })).not.toHaveFocus()
    expect(within(dialog).getByLabelText('Write a comment')).not.toHaveFocus()
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  it('the send button is only active with text; Enter makes a new line and Ctrl+Enter posts', async () => {
    addComment.mockResolvedValue(comment({ id: 'n', body: 'two\nlines' }))
    const dialog = await openModal()
    await within(dialog).findByText('No comments or notes yet.')
    const post = within(dialog).getByRole('button', { name: 'Post' })
    expect(post).toBeDisabled()
    const box = within(dialog).getByLabelText('Write a comment')
    await userEvent.type(box, 'two{Enter}lines')
    expect(box).toHaveValue('two\nlines')
    expect(post).toBeEnabled()
    expect(addComment).not.toHaveBeenCalled()
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(addComment).toHaveBeenCalledWith('r1', 'two\nlines')
  })

  it('the close button closes it and gives focus back to the icon', async () => {
    const dialog = await openModal()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close comments' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Comments' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Comments' })).toHaveFocus()
  })
})

describe('comment emoji', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getComments.mockResolvedValue([])
  })

  const openModal = async () => {
    renderAt('/recipe/r1')
    await userEvent.click(screen.getByRole('button', { name: /^Comments/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Comments' })
    await within(dialog).findByText('No comments or notes yet.')
    return dialog
  }
  const NAMES = ['Smile', 'So good I died', 'Tasty', 'Spicy', "Chef's kiss", 'Needs salt', 'Did not survive']

  it('has one row of seven named buttons, in order, right above the text box', async () => {
    const dialog = await openModal()
    const row = within(dialog).getByRole('group', { name: 'Add an emoji' })
    expect(within(row).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(NAMES)
    const box = within(dialog).getByLabelText('Write a comment')
    expect(row.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // 36px, 40px on touch screens
    for (const b of within(row).getAllByRole('button')) expect(b).toHaveClass('size-9', 'pointer-coarse:size-10')
  })

  it('names each emoji on hover (title) and on a long press on touch, without inserting it then', async () => {
    const dialog = await openModal()
    const row = within(dialog).getByRole('group', { name: 'Add an emoji' })
    expect(within(row).getAllByRole('button').map(b => b.getAttribute('title'))).toEqual(NAMES)
    const box = within(dialog).getByLabelText('Write a comment')
    const salt = within(row).getByRole('button', { name: 'Needs salt' })
    // jsdom has no PointerEvent, so the pointer type is set by hand
    const touch = (type: 'pointerDown' | 'pointerUp') => {
      const ev = createEvent[type](salt)
      Object.defineProperty(ev, 'pointerType', { value: 'touch' })
      fireEvent(salt, ev)
    }
    touch('pointerDown')
    await waitFor(() => expect(within(salt).getByText('Needs salt')).toBeInTheDocument())
    touch('pointerUp')
    fireEvent.click(salt)
    expect(box).toHaveValue('')
    // A short tap still inserts
    touch('pointerDown')
    touch('pointerUp')
    fireEvent.click(salt)
    expect(box).toHaveValue('\u{1F9C2} ')
  })

  it('draws the custom emoji in the text box with the emoji font', async () => {
    const dialog = await openModal()
    expect(within(dialog).getByLabelText('Write a comment')).toHaveClass('comment-emoji-font')
  })

  it('inserts the Unicode emoji at the cursor, keeps the focus in the box and puts the cursor behind it', async () => {
    const dialog = await openModal()
    const box = within(dialog).getByLabelText('Write a comment') as HTMLTextAreaElement
    await userEvent.type(box, 'hot soup')
    box.setSelectionRange(3, 3)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Spicy' }))
    expect(box).toHaveValue('hot \u{1F525} soup')
    expect(box).toHaveFocus()
    expect(box.selectionStart).toBe(6)
    expect(box.selectionEnd).toBe(6)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Did not survive' }))
    expect(box).toHaveValue('hot \u{1F525} \u26B0\uFE0F soup')
  })

  it('works from the keyboard', async () => {
    const dialog = await openModal()
    const box = within(dialog).getByLabelText('Write a comment')
    within(dialog).getByRole('button', { name: 'Smile' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(box).toHaveValue('\u{1F642} ')
    expect(box).toHaveFocus()
  })

  it('does not go past 1000 characters, counted in code points', async () => {
    const dialog = await openModal()
    const box = within(dialog).getByLabelText('Write a comment') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: '\u{1F525}'.repeat(1000) } })
    expect([...box.value]).toHaveLength(1000)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Spicy' }))
    expect([...box.value]).toHaveLength(1000)
    fireEvent.change(box, { target: { value: 'a'.repeat(1200) } })
    expect([...box.value]).toHaveLength(1000)
  })

  it('posts the Unicode emoji as text', async () => {
    addComment.mockResolvedValue(comment({ id: 'n', body: '\u{1F9C2}' }))
    const dialog = await openModal()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Needs salt' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Post' }))
    expect(addComment).toHaveBeenCalledWith('r1', '\u{1F9C2}')
  })

  it('shows emoji in comments as drawings, larger when alone, smaller in text, and HTML stays text', async () => {
    getComments.mockResolvedValue([
      comment({ id: 'a', body: '\u{1F480}\u{1F480}' }),
      comment({ id: 'b', body: 'so good :) <b>x</b> \u{1F525}' })
    ])
    renderAt('/recipe/r1', { count: 2 })
    await userEvent.click(screen.getByRole('button', { name: /^Comments/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Comments' })
    const items = await within(dialog).findAllByRole('listitem')
    for (const img of within(items[0]).getAllByRole('img', { name: 'So good I died' })) expect(img).toHaveClass('size-8')
    expect(within(items[1]).getByRole('img', { name: 'Smile' })).not.toHaveClass('size-8')
    expect(within(items[1]).getByRole('img', { name: 'Spicy' })).toBeInTheDocument()
    expect(items[1].querySelector('b')).toBeNull()
    expect(items[1]).toHaveTextContent('<b>x</b>')
  })
})


describe('opening through #comments', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getComments.mockResolvedValue([comment({ body: 'from the feed' })])
  })

  it('opens the modal at once, even when the icon itself would be hidden', async () => {
    renderAt('/recipe/r1#comments', { count: 1 })
    expect(await screen.findByRole('dialog', { name: 'Comments' })).toBeInTheDocument()
    expect(await screen.findByText('from the feed')).toBeInTheDocument()
  })

  it('does not open for someone who may not comment', () => {
    renderAt('/recipe/r1#comments', { canComment: false })
    expect(screen.queryByRole('dialog', { name: 'Comments' })).not.toBeInTheDocument()
    expect(getComments).not.toHaveBeenCalled()
  })

  it('closing removes the hash without adding a history entry, so Back still leaves the page', async () => {
    renderAt('/recipe/r1#comments', { count: 1 })
    const dialog = await screen.findByRole('dialog', { name: 'Comments' })
    expect(screen.getByTestId('where')).toHaveTextContent('/recipe/r1#comments')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close comments' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/recipe\/r1$/))
    expect(screen.queryByRole('dialog', { name: 'Comments' })).not.toBeInTheDocument()
    // history was [/start, /recipe/r1#comments]; the entry was replaced, so Back lands on /start, not on the same page again
    await userEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/start')
  })
})

describe('recipe detail page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getComments.mockResolvedValue([])
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  const renderPage = (entry = '/recipe/r1') =>
    renderWithProviders(
      <MemoryRouter initialEntries={[entry]}>
        <Routes><Route path="/recipe/:id" element={<RecipeDetailPage />} /></Routes>
      </MemoryRouter>
    )

  it("a friend's recipe: icon with count, and the author without the household name", async () => {
    getRecipe.mockResolvedValue(recipe({ canComment: true, commentCount: 2, authorUsername: 'ann', authorHouseholdName: 'The Annes' }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Comments (2)' })).toBeInTheDocument()
    expect(screen.getByText('by @ann')).toBeInTheDocument()
    expect(screen.queryByText(/The Annes/)).not.toBeInTheDocument()
  })

  it('shows the author display name in parentheses when sent', async () => {
    getRecipe.mockResolvedValue(recipe({ canComment: true, commentCount: 0, authorUsername: 'ann', authorDisplayName: 'Anna' }))
    renderPage()
    expect(await screen.findByText(/^by @ann/)).toHaveTextContent('by @ann (Anna)')
  })

  it('shows only the username to someone who may not see the name, also without comments', async () => {
    getRecipe.mockResolvedValue(recipe({ authorUsername: 'ann' }))
    renderPage()
    expect(await screen.findByText('by @ann')).toBeInTheDocument()
  })

  it("a housemate's recipe: the author is shown, and the recipe can still be edited", async () => {
    getRecipe.mockResolvedValue(recipe({ canEdit: true, canComment: true, commentCount: 0, authorUsername: 'ann' }))
    renderPage()
    expect(await screen.findByText('by @ann')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comments' })).toBeInTheDocument()
  })

  it('a recipe you added yourself: icon but no author', async () => {
    getRecipe.mockResolvedValue(recipe({ canEdit: true, canComment: true, commentCount: 0 }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Comments' })).toBeInTheDocument()
    expect(screen.queryByText(/^by @/)).not.toBeInTheDocument()
  })

  it('a stranger or signed-out visitor on a public recipe: no icon, no author, nothing about comments', async () => {
    getRecipe.mockResolvedValue(recipe({ visibility: 'public' }))
    renderPage()
    await screen.findByRole('heading', { name: 'Soup' })
    expect(screen.queryByRole('button', { name: /^Comments/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/^by @/)).not.toBeInTheDocument()
  })

  it('opens the modal from #comments once the recipe has loaded, and the count follows the list', async () => {
    getRecipe.mockResolvedValue(recipe({ canComment: true, commentCount: 5 }))
    getComments.mockResolvedValue([comment({ id: 'a' }), comment({ id: 'b' })])
    renderPage('/recipe/r1#comments')
    expect(await screen.findByRole('dialog', { name: 'Comments' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Comments (2)', hidden: true })).toBeInTheDocument())
  })
})
