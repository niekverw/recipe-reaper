import { screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import PendingFriendLink from '../components/PendingFriendLink'
import { ApiError } from '../offline/errors'
import { savePendingFriendLink, takePendingFriendLink } from '../utils/pendingFriendLink'

const { refreshMock, connectMock, authState } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  connectMock: vi.fn(), authState: { user: null as null | { id: string } }
}))

vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { connectByLink: connectMock } }
})
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ ...authState, refreshUser: refreshMock }) }))

function Where() {
  const l = useLocation()
  return <div data-testid="where">{l.pathname + l.search}</div>
}
const renderIt = () => renderWithProviders(<MemoryRouter initialEntries={['/']}><PendingFriendLink /><Where /></MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  authState.user = null
  connectMock.mockResolvedValue({ friend: { householdId: 'h', householdName: 'The Smiths', members: [] } })
})

describe('PendingFriendLink (after login, sign-up or Google)', () => {
  it('does nothing while signed out and keeps the link', async () => {
    savePendingFriendLink({ code: 'abc', returnTo: '/social' })
    renderIt()
    await new Promise(r => setTimeout(r, 30))
    expect(connectMock).not.toHaveBeenCalled()
    expect(takePendingFriendLink()).not.toBeNull()
  })

  it('connects once signed in, then goes back to the page it came from', async () => {
    savePendingFriendLink({ code: 'abc', returnTo: '/recipe/r1?f=abc' })
    authState.user = { id: 'u1' }
    renderIt()
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/recipe/r1?f=abc'))
    expect(connectMock).toHaveBeenCalledTimes(1)
    expect(connectMock).toHaveBeenCalledWith('abc')
    expect(await screen.findByText('You and The Smiths are now friends. Your fates are bound.')).toBeInTheDocument()
    expect(takePendingFriendLink()).toBeNull()
  })

  it('also continues when they are already friends (409)', async () => {
    savePendingFriendLink({ code: 'abc', returnTo: '/social' })
    authState.user = { id: 'u1' }
    connectMock.mockRejectedValue(new ApiError('Already friends', 409))
    renderIt()
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/social'))
    expect(await screen.findByText("You're already friends")).toBeInTheDocument()
  })

  it('tells them when the link no longer works, and still returns', async () => {
    savePendingFriendLink({ code: 'abc', returnTo: '/social' })
    authState.user = { id: 'u1' }
    connectMock.mockRejectedValue(new ApiError('Not found', 404))
    renderIt()
    expect(await screen.findByText('That friend link no longer works')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/social'))
  })

  it('ignores an old or broken stored link', async () => {
    sessionStorage.setItem('pendingFriendLink', JSON.stringify({ code: 'abc', returnTo: '/social', savedAt: Date.now() - 2 * 3600_000 }))
    authState.user = { id: 'u1' }
    renderIt()
    await new Promise(r => setTimeout(r, 30))
    expect(connectMock).not.toHaveBeenCalled()
    expect(screen.getByTestId('where')).toHaveTextContent('/')
  })

  it('never follows an external returnTo', () => {
    sessionStorage.setItem('pendingFriendLink', JSON.stringify({ code: 'abc', returnTo: 'https://evil.test', savedAt: Date.now() }))
    expect(takePendingFriendLink()).toBeNull()
  })

  it.each(['//evil.test', '/\\evil.test', '/\\/evil.test', '/.//evil.test', 42])('rejects the off-site returnTo %s', (returnTo) => {
    sessionStorage.setItem('pendingFriendLink', JSON.stringify({ code: 'abc', returnTo, savedAt: Date.now() }))
    expect(takePendingFriendLink()).toBeNull()
  })

  it('keeps path, query and hash of an in-app returnTo', () => {
    sessionStorage.setItem('pendingFriendLink', JSON.stringify({ code: 'abc', returnTo: '/recipe/1?f=abc#x', savedAt: Date.now() }))
    expect(takePendingFriendLink()).toEqual({ code: 'abc', returnTo: '/recipe/1?f=abc#x' })
  })
})
