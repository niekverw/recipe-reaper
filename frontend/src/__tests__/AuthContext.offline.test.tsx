import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from '../contexts/AuthContext'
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
})
