import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import { ToastProvider } from '../components/ui/Toast'
import { useFriendRefresh } from '../hooks/useFriendRefresh'
import { useConnectFriendLink } from '../hooks/useFriendLink'
import { ApiError } from '../offline/errors'
import { queryKeys } from '../query/keys'

const { connectMock, refreshMock, auth } = vi.hoisted(() => ({
  connectMock: vi.fn(), refreshMock: vi.fn(), auth: { user: { id: 'u1' } as { id: string; householdId?: string } }
}))
vi.mock('../services/friendsApi', async () => {
  const actual = await vi.importActual<typeof import('../services/friendsApi')>('../services/friendsApi')
  return { ...actual, friendsApi: { connectByLink: connectMock } }
})
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user, refreshUser: refreshMock }) }))

let client: QueryClient
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}><ToastProvider>{children}</ToastProvider></QueryClientProvider>
)

beforeEach(() => {
  vi.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  auth.user = { id: 'u1', householdId: 'h1' }
  connectMock.mockResolvedValue({ friend: { householdId: 'h2', householdName: 'The Smiths', members: [] } })
})

const seed = () => {
  for (const key of [queryKeys.friendsList, queryKeys.friendCode, queryKeys.feed, queryKeys.tags('my')]) client.setQueryData(key, 1)
}
const isInvalidated = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated

describe('useFriendRefresh', () => {
  it('afterFriendChange refreshes friends, the friend code, the feed and tags', async () => {
    seed()
    const { result } = renderHook(() => useFriendRefresh(), { wrapper })
    await result.current.afterFriendChange()
    expect(isInvalidated(queryKeys.friendsList)).toBe(true)
    expect(isInvalidated(queryKeys.friendCode)).toBe(true)
    expect(isInvalidated(queryKeys.feed)).toBe(true)
    expect(isInvalidated(queryKeys.tags('my'))).toBe(true)
  })

  it('adoptHousehold reloads the user only when there is no household yet', async () => {
    const { result, rerender } = renderHook(() => useFriendRefresh(), { wrapper })
    await result.current.adoptHousehold()
    expect(refreshMock).not.toHaveBeenCalled()
    auth.user = { id: 'u1' }
    rerender()
    await result.current.adoptHousehold()
    expect(refreshMock).toHaveBeenCalledTimes(1)
  })
})

describe('useConnectFriendLink', () => {
  it('connects, reloads the user when it had no household, and refreshes the feed', async () => {
    auth.user = { id: 'u1' }
    seed()
    const { result } = renderHook(() => useConnectFriendLink(), { wrapper })
    expect(await result.current('abc')).toBe(true)
    expect(connectMock).toHaveBeenCalledWith('abc')
    expect(refreshMock).toHaveBeenCalledTimes(1)
    expect(isInvalidated(queryKeys.feed)).toBe(true)
  })

  it('does not reload the user that already has a household', async () => {
    const { result } = renderHook(() => useConnectFriendLink(), { wrapper })
    expect(await result.current('abc')).toBe(true)
    expect(refreshMock).not.toHaveBeenCalled()
  })

  it('counts "already friends" as success, and fails on other errors', async () => {
    const { result } = renderHook(() => useConnectFriendLink(), { wrapper })
    connectMock.mockRejectedValueOnce(new ApiError('Already', 409))
    expect(await result.current('abc')).toBe(true)
    connectMock.mockRejectedValueOnce(new ApiError('Boom', 500))
    expect(await result.current('abc')).toBe(false)
    await waitFor(() => expect(connectMock).toHaveBeenCalledTimes(2))
  })
})
