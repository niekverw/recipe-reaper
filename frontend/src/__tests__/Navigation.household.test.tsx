import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Navigation from '../components/Navigation'

const { list, refreshUser, auth } = vi.hoisted(() => ({
  list: vi.fn(), refreshUser: vi.fn(), auth: { user: { id: 'u1' } as { id: string; householdId?: string } }
}))
vi.mock('../services/friendsApi', async () => ({
  ...(await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')),
  friendsApi: { list }
}))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user, refreshUser }) }))
vi.mock('../contexts/ThemeContext', () => ({ useTheme: () => ({ isDark: false, toggleTheme: vi.fn() }) }))

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><Navigation /></MemoryRouter>
  </QueryClientProvider>
)

describe('Navigation: a household made by receiving a friend request', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    refreshUser.mockResolvedValue(undefined)
    auth.user = { id: 'u1' }
  })

  it('reloads the user when a request shows up for someone without a household', async () => {
    list.mockResolvedValue({ friends: [], incoming: [{ id: 'q', householdName: 'X', username: 'x', createdAt: '' }], outgoing: [] })
    mount()
    await waitFor(() => expect(refreshUser).toHaveBeenCalled())
  })

  it('does nothing when there is no friend data, or the user has a household', async () => {
    list.mockResolvedValue({ friends: [], incoming: [], outgoing: [] })
    mount()
    auth.user = { id: 'u1', householdId: 'h1' }
    list.mockResolvedValue({ friends: [], incoming: [{ id: 'q', householdName: 'X', username: 'x', createdAt: '' }], outgoing: [] })
    mount()
    await new Promise(r => setTimeout(r, 50))
    expect(refreshUser).not.toHaveBeenCalled()
  })
})
