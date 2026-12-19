import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { ToastProvider } from '../components/ui/Toast'
import LoginPage from '../pages/LoginPage'
import AuthCallbackPage from '../pages/AuthCallbackPage'
import PendingFriendLink from '../components/PendingFriendLink'
import { savePendingFriendLink } from '../utils/pendingFriendLink'

const { auth, connectMock, refreshUser } = vi.hoisted(() => ({
  refreshUser: vi.fn(),
  auth: { user: null as null | { id: string; householdId?: string }, isLoading: false },
  connectMock: vi.fn()
}))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ ...auth, refreshUser })
}))
vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { connectByLink: connectMock } }
})
// The forms call the auth API; here only what happens after a successful sign-in matters
const formSuccess = vi.hoisted(() => ({ current: undefined as undefined | (() => void) }))
vi.mock('../components/auth/LoginForm', () => ({
  default: ({ onSuccess }: { onSuccess?: () => void }) => { formSuccess.current = onSuccess; return <button>Sign in</button> }
}))
vi.mock('../components/auth/RegisterForm', () => ({ default: () => null }))

function Where() {
  const l = useLocation()
  return <div data-testid="where">{l.pathname + l.search}</div>
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}><ToastProvider>
      <MemoryRouter initialEntries={['/home-before', path]} initialIndex={1}>
        <PendingFriendLink />
        <Where />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="*" element={<div>page</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider></QueryClientProvider>
  )
}
const where = () => screen.getByTestId('where')

beforeEach(() => {
  vi.clearAllMocks()
  refreshUser.mockResolvedValue(undefined)
  sessionStorage.clear()
  auth.user = null
  formSuccess.current = undefined
  auth.isLoading = false
  connectMock.mockResolvedValue({ friend: { householdId: 'h', householdName: 'The Smiths', members: [] } })
})

describe('after signing in', () => {
  it('a password sign-in goes to the recipes page at /', async () => {
    auth.user = { id: 'u1', householdId: 'h1' }
    renderAt('/login')
    await waitFor(() => expect(where()).toHaveTextContent(/^\/$/))
  })

  it('opening /login while signed in goes to /', async () => {
    auth.user = { id: 'u1', householdId: 'h1' }
    renderAt('/login')
    await waitFor(() => expect(where()).toHaveTextContent(/^\/$/))
  })

  it('a Google sign-in (callback page) goes to /', async () => {
    auth.user = { id: 'u1', householdId: 'h1' }
    renderAt('/auth/callback')
    await waitFor(() => expect(where()).toHaveTextContent(/^\/$/))
  })

  it('a pending friend link still wins after a password sign-in', async () => {
    // The user shows up, the connect call finishes, and only then does the form report success
    savePendingFriendLink({ code: 'abc', returnTo: '/social?tab=friends' })
    auth.user = { id: 'u1', householdId: 'h1' }
    renderAt('/login')
    await waitFor(() => expect(where()).toHaveTextContent('/social?tab=friends'))
    // The form reports success after the page has already moved on (the real one waits for the household first)
    formSuccess.current?.()
    await new Promise(r => setTimeout(r, 30))
    expect(where()).toHaveTextContent('/social?tab=friends')
    expect(connectMock).toHaveBeenCalledWith('abc')
  })

  it('a pending friend link still wins after a Google sign-in', async () => {
    // The connect call takes a moment on a real network; the login redirect happens meanwhile
    connectMock.mockImplementation(() => new Promise(r => setTimeout(() => r({ friend: { householdId: 'h', householdName: 'The Smiths', members: [] } }), 30)))
    savePendingFriendLink({ code: 'abc', returnTo: '/recipe/r1?f=abc' })
    auth.user = { id: 'u1', householdId: 'h1' }
    renderAt('/auth/callback')
    await waitFor(() => expect(where()).toHaveTextContent('/recipe/r1?f=abc'))
    await new Promise(r => setTimeout(r, 50))
    expect(where()).toHaveTextContent('/recipe/r1?f=abc')
  })
})
