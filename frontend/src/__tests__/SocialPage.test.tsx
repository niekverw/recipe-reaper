import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import SocialPage from '../pages/SocialPage/SocialPage'
import Navigation from '../components/Navigation'

const api = vi.hoisted(() => ({
  list: vi.fn(), suggestions: vi.fn(), search: vi.fn(), sendRequest: vi.fn(),
  accept: vi.fn(), decline: vi.fn(), getCode: vi.fn()
}))

vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: api }
})
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', username: 'grim-garlic-13', displayName: 'Me' }, isLoading: false })
}))
vi.mock('../contexts/ThemeContext', () => ({ useTheme: () => ({ isDark: false, toggleTheme: vi.fn() }) }))

const empty = { friends: [], incoming: [], outgoing: [] }

function renderSocial(path = '/social') {
  return renderWithProviders(
    <MemoryRouter initialEntries={[path]}>
      <Navigation />
      <Routes>
        <Route path="/social" element={<SocialPage />} />
        <Route path="/settings" element={<div>settings page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.list.mockResolvedValue(empty)
  api.suggestions.mockResolvedValue([])
  api.search.mockResolvedValue([])
  api.sendRequest.mockResolvedValue({ message: 'ok' })
  api.accept.mockResolvedValue({ message: 'ok' })
  api.decline.mockResolvedValue({ message: 'ok' })
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
})

describe('SocialPage / Friends tab', () => {
  it('shows the username line and only the add-friends section when there is nothing else', async () => {
    renderSocial()
    expect(await screen.findByText('@grim-garlic-13')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change your username' })).toHaveAttribute('href', '/settings')
    expect(screen.getByRole('heading', { name: 'Add friends' })).toBeInTheDocument()
    for (const hidden of ['Friend requests', 'Friends', 'You may know']) {
      expect(screen.queryByRole('heading', { name: hidden })).not.toBeInTheDocument()
    }
    expect(screen.queryByText(/Sent requests/)).not.toBeInTheDocument()
    // no tab bar while there is only one tab
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('ignores an unknown ?tab= and still shows friends', async () => {
    renderSocial('/social?tab=feed')
    expect(await screen.findByRole('heading', { name: 'Add friends' })).toBeInTheDocument()
  })

  it('lists friends linking to their page, and requests in a collapsed section', async () => {
    api.list.mockResolvedValue({
      friends: [{ id: 'f1', householdId: 'h2', householdName: 'The Smiths', members: [{ username: 'ann', displayName: 'Ann' }, { username: 'bob' }], since: 'x' }],
      incoming: [],
      outgoing: [{ id: 'o1', members: [{ username: 'zed' }], createdAt: 'x' }]
    })
    renderSocial()
    const link = await screen.findByRole('link', { name: /The Smiths/ })
    expect(link).toHaveAttribute('href', '/social/friends/h2')
    expect(link).toHaveTextContent('@ann, @bob')
    const details = screen.getByText('Sent requests (1)').closest('details')!
    expect(details).not.toHaveAttribute('open')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel request to @zed' }))
    await waitFor(() => expect(api.decline).toHaveBeenCalledWith('o1'))
  })

  it('accepts and declines incoming requests, and a double click sends once', async () => {
    api.list.mockResolvedValue({ ...empty, incoming: [{ id: 'r1', householdName: 'Cooks', username: 'ann', createdAt: 'x' }] })
    let release!: () => void
    api.accept.mockReturnValue(new Promise(res => { release = () => res({ message: 'ok' }) }))
    renderSocial()
    expect(await screen.findByText('Cooks', { exact: false })).toBeInTheDocument()
    const accept = screen.getByRole('button', { name: 'Accept request from @ann' })
    await userEvent.dblClick(accept)
    expect(api.accept).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Decline request from @ann' })).toBeDisabled()
    release()
    await waitFor(() => expect(api.list.mock.calls.length).toBeGreaterThan(1))
  })

  it('declines a request', async () => {
    api.list.mockResolvedValue({ ...empty, incoming: [{ id: 'r1', householdName: 'Cooks', username: 'ann', createdAt: 'x' }] })
    renderSocial()
    await userEvent.click(await screen.findByRole('button', { name: 'Decline request from @ann' }))
    await waitFor(() => expect(api.decline).toHaveBeenCalledWith('r1'))
  })

  it('searches by username and adds someone', async () => {
    api.search.mockResolvedValue([
      { username: 'ann', status: 'none' },
      { username: 'bob', status: 'outgoing', requestId: 'o2' },
      { username: 'cat', status: 'incoming', requestId: 'i3' }
    ])
    renderSocial()
    await userEvent.type(await screen.findByLabelText('Search by username'), '@an')
    await userEvent.click(await screen.findByRole('button', { name: 'Add @ann as a friend' }))
    expect(api.search).toHaveBeenCalledWith('an')
    await waitFor(() => expect(api.sendRequest).toHaveBeenCalledWith('ann'))
    expect(screen.getByText('Requested')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Accept request from @cat' }))
    await waitFor(() => expect(api.accept).toHaveBeenCalledWith('i3'))
  })

  it('does not search for fewer than 2 characters, and says when nobody is found', async () => {
    renderSocial()
    const input = await screen.findByLabelText('Search by username')
    await userEvent.type(input, 'a')
    await new Promise(r => setTimeout(r, 400))
    expect(api.search).not.toHaveBeenCalled()
    await userEvent.type(input, 'b')
    expect(await screen.findByText('No one found with that username.')).toBeInTheDocument()
  })

  it('shows at most 3 suggestions with an Add button', async () => {
    api.suggestions.mockResolvedValue(['a', 'b', 'c', 'd', 'e'].map(u => ({ username: u + 'xx', members: [], viaHouseholdName: 'Smiths' })))
    renderSocial()
    expect(await screen.findAllByRole('button', { name: /^Add @/ })).toHaveLength(3)
    expect(screen.getAllByText(/friends with Smiths/)).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'Add @axx as a friend' }))
    await waitFor(() => expect(api.sendRequest).toHaveBeenCalledWith('axx'))
  })

  it('copies the friend link when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    api.getCode.mockResolvedValue({ code: 'abc', link: 'https://x.test/f/abc' })
    renderSocial()
    await userEvent.click(await screen.findByRole('button', { name: 'Share invite link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('https://x.test/f/abc')))
    expect(await screen.findByText('Link copied')).toBeInTheDocument()
  })

  it('shows an error with retry when the list fails to load', async () => {
    api.list.mockRejectedValueOnce(new Error('Server down'))
    renderSocial()
    expect(await screen.findByText('Server down')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText('Server down')).not.toBeInTheDocument())
  })
})

describe('Social nav item', () => {
  it('has no badge without requests', async () => {
    renderSocial()
    expect(await screen.findByRole('link', { name: 'Social' })).toBeInTheDocument()
  })

  it('shows the number of incoming requests', async () => {
    api.list.mockResolvedValue({ ...empty, incoming: [
      { id: 'r1', householdName: 'A', username: 'a1', createdAt: 'x' },
      { id: 'r2', householdName: 'B', username: 'b1', createdAt: 'x' }
    ] })
    renderSocial()
    const nav = await screen.findByRole('link', { name: 'Social, 2 friend requests' })
    expect(within(nav).getByText('2')).toBeInTheDocument()
  })
})
