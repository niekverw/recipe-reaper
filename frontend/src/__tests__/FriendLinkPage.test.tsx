import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import FriendLinkPage from '../pages/FriendLinkPage'
import { ApiError } from '../offline/errors'
import { takePendingFriendLink } from '../utils/pendingFriendLink'

const { refreshMock, previewMock, connectMock, authState } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  previewMock: vi.fn(), connectMock: vi.fn(), authState: { user: null as null | { id: string }, isLoading: false }
}))

vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { previewLink: previewMock, connectByLink: connectMock } }
})
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ ...authState, refreshUser: refreshMock }) }))

const preview = (relationship: string | null) => ({
  household: { name: 'The Smiths', members: [{ username: 'ann' }, { username: 'bob' }] }, relationship
})

function Where() {
  const l = useLocation()
  return <div data-testid="where">{l.pathname}</div>
}

function renderLink() {
  return renderWithProviders(
    <MemoryRouter initialEntries={['/f/abc123']}>
      <Routes>
        <Route path="/f/:code" element={<FriendLinkPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  authState.user = null
  authState.isLoading = false
  connectMock.mockResolvedValue({ friend: { householdId: 'h', householdName: 'The Smiths', members: [] } })
})

describe('FriendLinkPage', () => {
  it('signed out: shows who wants to be friends and sends them to sign in, remembering the link', async () => {
    previewMock.mockResolvedValue(preview(null))
    renderLink()
    expect(await screen.findByRole('heading', { name: '@ann, @bob wants to be friends' })).toBeInTheDocument()
    expect(screen.getByText('The Smiths')).toBeInTheDocument()
    expect(previewMock).toHaveBeenCalledWith('abc123')
    // nothing is stored until they choose to sign in
    expect(sessionStorage.length).toBe(0)
    await userEvent.click(screen.getByRole('button', { name: 'Sign up or sign in to be friends' }))
    expect(await screen.findByTestId('where')).toHaveTextContent('/login')
    expect(takePendingFriendLink()).toEqual({ code: 'abc123', returnTo: '/social?tab=friends' })
    expect(connectMock).not.toHaveBeenCalled()
  })

  it('signed in: becoming friends connects once and opens the Friends tab', async () => {
    authState.user = { id: 'u1' }
    previewMock.mockResolvedValue(preview('none'))
    renderLink()
    const button = await screen.findByRole('button', { name: 'Become friends' })
    await userEvent.dblClick(button)
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/social'))
    expect(connectMock).toHaveBeenCalledTimes(1)
    expect(connectMock).toHaveBeenCalledWith('abc123')
  })

  it('treats "already friends" from the server as success', async () => {
    authState.user = { id: 'u1' }
    previewMock.mockResolvedValue(preview('outgoing'))
    connectMock.mockRejectedValue(new ApiError('Already friends', 409))
    renderLink()
    await userEvent.click(await screen.findByRole('button', { name: 'Become friends' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/social'))
  })

  it('stays on the page and lets you retry when connecting fails', async () => {
    authState.user = { id: 'u1' }
    previewMock.mockResolvedValue(preview('none'))
    connectMock.mockRejectedValue(new ApiError('Server error', 500))
    renderLink()
    await userEvent.click(await screen.findByRole('button', { name: 'Become friends' }))
    expect(await screen.findByText('Server error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Become friends' })).toBeEnabled()
  })

  it('own link and existing friends get no connect button', async () => {
    authState.user = { id: 'u1' }
    previewMock.mockResolvedValue(preview('own'))
    const { unmount } = renderLink()
    expect(await screen.findByText(/You can't summon yourself/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Become friends' })).not.toBeInTheDocument()
    unmount()

    previewMock.mockResolvedValue(preview('friends'))
    renderLink()
    expect(await screen.findByText("You're already friends. Your fates are bound.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Become friends' })).not.toBeInTheDocument()
  })

  it('unknown link', async () => {
    previewMock.mockRejectedValue(new ApiError('Not found', 404))
    renderLink()
    expect(await screen.findByRole('heading', { name: "This summons has crumbled" })).toBeInTheDocument()
  })

  it('other errors can be retried', async () => {
    previewMock.mockRejectedValueOnce(new ApiError('Boom', 500)).mockResolvedValue(preview(null))
    renderLink()
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: /wants to be friends/ })).toBeInTheDocument()
  })
})
