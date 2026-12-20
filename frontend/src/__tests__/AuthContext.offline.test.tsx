import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from '../contexts/AuthContext'
import { queryClient } from '../query/client'
import { queryKeys } from '../query/keys'
import { ensureOwner, wipeAll, getOwner, dbSet, dbKeys } from '../offline/db'

function Probe() {
  const { user, isLoading } = useAuth()
  return <div data-testid="probe">{isLoading ? 'loading' : user ? `user:${user.id}:${user.householdId ?? ''}` : 'anon'}</div>
}

const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

const fetchMock = () => globalThis.fetch as unknown as ReturnType<typeof vi.fn>

beforeEach(async () => {
  await wipeAll()
  fetchMock().mockReset()
})

describe('AuthProvider offline fallback', () => {
  it('falls back to the persisted owner when the network is down', async () => {
    await ensureOwner({ id: 'u1', householdId: 'h1', email: 'a@b.c', displayName: 'A' })
    fetchMock().mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('user:u1:h1'))
  })

  it('keeps the username in the offline session so nameless users still get a nav label', async () => {
    await ensureOwner({ id: 'u1', householdId: null, email: null, username: 'ghoul', displayName: '' })
    expect((await getOwner())?.username).toBe('ghoul')
    fetchMock().mockRejectedValue(new TypeError('Failed to fetch'))
    function Name() { const { user } = useAuth(); return <div data-testid="n">{user?.username}</div> }
    render(<AuthProvider><Name /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('n')).toHaveTextContent('ghoul'))
  })

  it('stays logged out offline when nothing is persisted', async () => {
    fetchMock().mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('anon'))
  })

  it('does NOT fall back when the server says authenticated:false', async () => {
    await ensureOwner({ id: 'u1', householdId: null })
    fetchMock().mockImplementation(() => jsonResponse({ authenticated: false }))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('anon'))
  })

  it('treats a 502 HTML response as offline and uses the persisted owner', async () => {
    await ensureOwner({ id: 'u1', householdId: null })
    fetchMock().mockImplementation(() => Promise.resolve(new Response('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('user:u1'))
  })

  it('treats a 200 non-JSON body as offline', async () => {
    await ensureOwner({ id: 'u1', householdId: null })
    fetchMock().mockImplementation(() => Promise.resolve(new Response('<html>oops</html>', { status: 200 })))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('user:u1'))
  })

  it('authenticated:false wipes offline data and a later offline start stays anonymous', async () => {
    await ensureOwner({ id: 'u1', householdId: null })
    await dbSet('sl:u1:none', { items: [], savedAt: 1, ops: [], failed: [] })
    fetchMock().mockImplementation(() => jsonResponse({ authenticated: false }))
    const { unmount } = render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('anon'))
    await waitFor(async () => expect(await getOwner()).toBeUndefined())
    expect(await dbKeys()).toEqual([])
    unmount()
    fetchMock().mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('anon'))
  })

  it('authenticated:false keeps unsynced ops but never rebuilds the session offline', async () => {
    await ensureOwner({ id: 'u1', householdId: null })
    const op = { opId: 'o', seq: 1, type: 'toggle', itemId: 'x', payload: {}, createdAt: 1, attempts: 0 }
    await dbSet('sl:u1:none', { items: null, savedAt: null, ops: [op], failed: [] })
    fetchMock().mockImplementation(() => jsonResponse({ authenticated: false }))
    const { unmount } = render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('anon'))
    await waitFor(async () => expect((await getOwner())?.sessionExpired).toBe(true))
    expect(await dbKeys()).toContain('sl:u1:none')
    unmount()
    fetchMock().mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('anon'))
    await ensureOwner({ id: 'other' }) // a different user signing in wipes it
    expect(await dbKeys()).not.toContain('sl:u1:none')
  })

  it('records the owner after a successful status check and wipes another user\'s data', async () => {
    await ensureOwner({ id: 'old' })
    await dbSet('sl:old:none', { ops: [] })
    fetchMock().mockImplementation((url: string) =>
      String(url).includes('/auth/status')
        ? jsonResponse({ authenticated: true, user: { id: 'new', email: 'n@x.y', displayName: 'N' } })
        : jsonResponse({ household: null }))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('user:new'))
    expect((await getOwner())?.userId).toBe('new')
    expect((await dbKeys()).filter(k => k.startsWith('sl:old'))).toEqual([])
  })

  it('a household change drops the cached friend code and friends data', async () => {
    await ensureOwner({ id: 'u1', householdId: 'old' })
    queryClient.setQueryData(queryKeys.friendCode, { code: 'oldcode', link: 'x' })
    queryClient.setQueryData(queryKeys.friendsList, { friends: [], incoming: [], outgoing: [] })
    fetchMock().mockImplementation((url: string) =>
      String(url).includes('/auth/status')
        ? jsonResponse({ authenticated: true, user: { id: 'u1', householdId: 'new', email: 'n@x.y', displayName: 'N' } })
        : jsonResponse({ household: null }))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('user:u1:new'))
    await waitFor(() => expect(queryClient.getQueryData(queryKeys.friendCode)).toBeUndefined())
    expect(queryClient.getQueryData(queryKeys.friendsList)).toBeUndefined()
  })

  it('keeps the cache when the household is the same', async () => {
    await ensureOwner({ id: 'u1', householdId: 'h1' })
    queryClient.setQueryData(queryKeys.friendCode, { code: 'c', link: 'x' })
    fetchMock().mockImplementation((url: string) =>
      String(url).includes('/auth/status')
        ? jsonResponse({ authenticated: true, user: { id: 'u1', householdId: 'h1', email: 'n@x.y', displayName: 'N' } })
        : jsonResponse({ household: null }))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('user:u1:h1'))
    expect(queryClient.getQueryData(queryKeys.friendCode)).toEqual({ code: 'c', link: 'x' })
  })
})
