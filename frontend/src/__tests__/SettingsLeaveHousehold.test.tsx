import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import SettingsPage from '../pages/SettingsPage'

const { leaveMock, friends } = vi.hoisted(() => ({ leaveMock: vi.fn(), friends: { list: [] as unknown[] } }))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'a@b.c', displayName: 'Ann', username: 'ann', householdId: 'h1' },
    household: { id: 'h1', name: 'Home', createdBy: 'u1', createdAt: 'x' },
    createHousehold: vi.fn(), joinHousehold: vi.fn(), leaveHousehold: leaveMock, logout: vi.fn(), refreshUser: vi.fn()
  })
}))
vi.mock('../hooks/useFriends', () => ({ useFriends: () => ({ data: { friends: friends.list, incoming: [], outgoing: [] } }) }))
vi.mock('../components/settings/PasswordSection', () => ({ default: () => null }))
vi.mock('../components/settings/UsernameSection', () => ({ default: () => null }))
vi.mock('../services/api', async () => ({
  ...(await vi.importActual<typeof import('../services/api')>('../services/api')),
  apiService: { getCurrentHousehold: vi.fn().mockResolvedValue({ household: { id: 'h1', name: 'Home', inviteCode: 'ABC', createdBy: 'u1', createdAt: 'x', members: [] } }) }
}))

const openLeaveDialog = async () => {
  renderWithProviders(<MemoryRouter><SettingsPage /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: 'Leave Household' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  leaveMock.mockResolvedValue(undefined)
  friends.list = []
})

describe('leaving a household', () => {
  it('warns that the household\'s friends are lost too, when there are friends', async () => {
    friends.list = [{ id: 'f', householdId: 'h2', householdName: 'The Anns', members: [], since: 'x' }]
    await openLeaveDialog()
    expect(await screen.findByText(/You will lose access to all household recipes\. You'll also lose this household's friends\./)).toBeInTheDocument()
    expect(screen.getByText(/If you leave this household, you will lose access to all household recipes\. You'll also lose/)).toBeInTheDocument()
  })

  it('does not mention friends when there are none', async () => {
    await openLeaveDialog()
    expect(await screen.findByText('You will lose access to all household recipes.')).toBeInTheDocument()
    expect(screen.queryByText(/lose this household's friends/)).not.toBeInTheDocument()
  })
})
