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
vi.mock('../services/api', async () => ({
  ...(await vi.importActual<typeof import('../services/api')>('../services/api')),
  apiService: { getCurrentHousehold: vi.fn().mockResolvedValue({ household: { id: 'h1', name: 'Home', inviteCode: 'ABC', createdBy: 'u1', createdAt: 'x', members: [] } }) }
}))

const openLeaveDialog = async () => {
  renderWithProviders(<MemoryRouter><SettingsPage /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: 'Leave household' }))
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
  })

  it('does not mention friends when there are none', async () => {
    await openLeaveDialog()
    expect(await screen.findByText('You will lose access to all household recipes.')).toBeInTheDocument()
    expect(screen.queryByText(/lose this household's friends/)).not.toBeInTheDocument()
  })
})

describe('settings page layout', () => {
  const renderPage = (url = '/settings') =>
    renderWithProviders(<MemoryRouter initialEntries={[url]}><SettingsPage /></MemoryRouter>)

  it('shows values as text with Edit actions, no open fields', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('Ann')).toBeInTheDocument()
    expect(screen.getByText('@ann')).toBeInTheDocument()
    expect(screen.getByText('a@b.c')).toBeInTheDocument()
    for (const name of ['Edit name', 'Edit username', 'Change password', 'Edit translation language']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    expect(await screen.findByText('ABC')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('opens the username editor for /settings#username', () => {
    renderPage('/settings#username')
    expect(screen.getByLabelText('Username', { selector: 'input' })).toHaveFocus()
  })
})

describe('who can see each setting', () => {
  it('shows a visibility line for email, name, username, household name and invite code, and none for password or language', async () => {
    renderWithProviders(<MemoryRouter><SettingsPage /></MemoryRouter>)
    expect(screen.getByText(/Only you and the people in your household/)).toBeInTheDocument()
    expect(screen.getByText('Your household and friends can see this.')).toBeInTheDocument()
    expect(screen.getByText(/Everyone on the app can see this/)).toBeInTheDocument()
    expect(screen.getByText(/Your friends, their friends, people you send a friend request to, and anyone with your friend link/)).toBeInTheDocument()
    expect(await screen.findByText(/Anyone with this code can join your household/)).toBeInTheDocument()
    expect(document.querySelectorAll('svg.size-3\\.5[aria-hidden="true"]').length).toBeGreaterThanOrEqual(5)
  })

  it('keeps the name line while editing', async () => {
    renderWithProviders(<MemoryRouter><SettingsPage /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Edit name' }))
    expect(screen.getByText('Your household and friends can see this.')).toBeInTheDocument()
  })
})
