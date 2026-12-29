import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { AuthProvider, useAuth, SLOW_AUTH_MS } from '../contexts/AuthContext'
import { ensureOwner, wipeAll } from '../offline/db'

let auth: ReturnType<typeof useAuth>
function Probe() {
  auth = useAuth()
  return <div data-testid="probe">{auth.isLoading ? 'loading' : auth.user ? `user:${auth.user.id}` : 'anon'}</div>
}
const probe = () => screen.getByTestId('probe')
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
const fetchMock = () => globalThis.fetch as unknown as ReturnType<typeof vi.fn>
const patient = { timeout: SLOW_AUTH_MS + 3000 }

let answerStatus: (body: unknown) => void
beforeEach(async () => {
  await wipeAll()
  fetchMock().mockReset()
  fetchMock().mockImplementation((url: string) => {
    if (String(url).includes('/auth/status')) return new Promise(r => { answerStatus = body => r(json(body)) })
    if (String(url).includes('/auth/login')) return Promise.resolve(json({ user: { id: 'u2' } }))
    return Promise.resolve(json({ household: null }))
  })
})

describe('AuthProvider with a server that does not answer', () => {
  it('starts from the saved session after 3s; a later authenticated:false signs out', async () => {
    await ensureOwner({ id: 'u1' })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(probe()).toHaveTextContent('loading')
    await waitFor(() => expect(probe()).toHaveTextContent('user:u1'), patient)
    await act(async () => answerStatus({ authenticated: false }))
    await waitFor(() => expect(probe()).toHaveTextContent('anon'))
  }, 15_000)

  it('keeps waiting without a saved session', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    await new Promise(r => setTimeout(r, SLOW_AUTH_MS + 200))
    expect(probe()).toHaveTextContent('loading')
  }, 15_000)

  it('ignores an answer that arrives after a login', async () => {
    await ensureOwner({ id: 'u1' })
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(probe()).toHaveTextContent('user:u1'), patient)
    await act(() => auth.login({ identifier: 'b', password: 'c' } as never))
    expect(probe()).toHaveTextContent('user:u2')
    await act(async () => answerStatus({ authenticated: false }))
    await new Promise(r => setTimeout(r, 50))
    expect(probe()).toHaveTextContent('user:u2')
  }, 15_000)
})
