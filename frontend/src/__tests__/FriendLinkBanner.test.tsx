import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { FriendLinkBanner } from '../components/FriendLinkBanner'
import { takePendingFriendLink } from '../utils/pendingFriendLink'

const { refreshMock, previewMock, connectMock, authState } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  previewMock: vi.fn(), connectMock: vi.fn(), authState: { user: null as null | { id: string } }
}))

vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { previewLink: previewMock, connectByLink: connectMock } }
})
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ ...authState, refreshUser: refreshMock }) }))

const preview = (relationship: string | null) => ({
  household: { name: 'The Smiths', members: [{ username: 'ann' }] }, relationship
})
function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>
}
const renderIt = () => renderWithProviders(
  <MemoryRouter><FriendLinkBanner code="abc" returnTo="/recipe/r1?f=abc" /><Where /></MemoryRouter>
)

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  authState.user = null
  connectMock.mockResolvedValue({ friend: { householdId: 'h', householdName: 'The Smiths', members: [] } })
})

describe('FriendLinkBanner (recipe opened with ?f=)', () => {
  it('signed out: invites to sign up and remembers the recipe to return to', async () => {
    previewMock.mockResolvedValue(preview(null))
    renderIt()
    expect(await screen.findByText(/Sign up to save this recipe and be friends with/)).toHaveTextContent('@ann · The Smiths')
    await userEvent.click(screen.getByRole('button', { name: 'Sign up or sign in' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/login')
    expect(takePendingFriendLink()).toEqual({ code: 'abc', returnTo: '/recipe/r1?f=abc' })
  })

  it('signed in, not friends: one tap adds the friend, then the banner goes away', async () => {
    authState.user = { id: 'u1' }
    previewMock.mockResolvedValue(preview('none'))
    renderIt()
    expect(await screen.findByText(/Hungry for more\?/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add as friend' }))
    await waitFor(() => expect(connectMock).toHaveBeenCalledWith('abc'))
    await waitFor(() => expect(screen.queryByText(/Hungry for more\?/)).not.toBeInTheDocument())
  })

  it('can be dismissed', async () => {
    previewMock.mockResolvedValue(preview(null))
    renderIt()
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss alert' }))
    expect(screen.queryByText(/Sign up to save/)).not.toBeInTheDocument()
  })

  it.each(['own', 'friends'])('is not shown for relationship %s', async (relationship) => {
    authState.user = { id: 'u1' }
    previewMock.mockResolvedValue(preview(relationship))
    renderIt()
    await waitFor(() => expect(previewMock).toHaveBeenCalled())
    await new Promise(r => setTimeout(r, 20))
    expect(screen.queryByRole('button', { name: 'Dismiss alert' })).not.toBeInTheDocument()
  })

  it('is not shown for a broken code', async () => {
    previewMock.mockRejectedValue(new Error('nope'))
    renderIt()
    await waitFor(() => expect(previewMock).toHaveBeenCalled())
    await new Promise(r => setTimeout(r, 20))
    expect(screen.queryByRole('button', { name: 'Dismiss alert' })).not.toBeInTheDocument()
  })
})
