import { ApiError, NetworkError } from '../offline/errors'
import { GET_TIMEOUT_MS, withTimeout } from '../offline/timeout'
import type { Recipe } from './api'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

/** `displayName` is only sent for friends. */
export interface FriendMember { username: string; displayName?: string }

export interface Friend {
  id: string
  householdId: string
  householdName: string
  members: FriendMember[]
  since: string
}
export interface IncomingRequest { id: string; householdName: string; username: string; createdAt: string }
export interface OutgoingRequest { id: string; members: FriendMember[]; createdAt: string }
export interface FriendsList { friends: Friend[]; incoming: IncomingRequest[]; outgoing: OutgoingRequest[] }

export type Relationship = 'own' | 'friends' | 'incoming' | 'outgoing' | 'none'
/** `relationship` is null when the visitor is not signed in. */
export interface LinkPreview {
  household: { name: string; members: FriendMember[] }
  relationship: Relationship | null
}

export interface Suggestion { username: string; members: FriendMember[]; viaHouseholdName: string }
export interface SearchResult { username: string; status: 'none' | 'outgoing' | 'incoming'; requestId?: string }

export interface FriendRecipes {
  household: { id: string; name: string; members: FriendMember[] }
  recipes: Recipe[]
  total: number
}

function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isGet = (init.method || 'GET') === 'GET'
  return withTimeout(isGet ? GET_TIMEOUT_MS : undefined, init.signal, async signal => {
    let response: Response
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        credentials: 'include',
        ...init,
        signal,
        headers: init.body ? { 'Content-Type': 'application/json' } : undefined
      })
    } catch (err) {
      throw new NetworkError(undefined, { cause: err })
    }
    const data = await response.json().catch(err => {
      if (signal?.aborted) throw err
      return {}
    })
    if (!response.ok) {
      throw new ApiError(data.error?.message || `Something went wrong (${response.status})`, response.status)
    }
    return data as T
  })
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const friendsApi = {
  list: () => request<FriendsList>('/friends'),
  suggestions: async () => (await request<{ suggestions: Suggestion[] }>('/friends/suggestions')).suggestions,
  search: async (q: string) =>
    (await request<{ results: SearchResult[] }>(`/users/search?q=${encodeURIComponent(q)}`)).results,
  sendRequest: (username: string) => post<{ message: string }>('/friends/requests', { username }),
  accept: (id: string) => post<{ message: string }>(`/friends/requests/${encodeURIComponent(id)}/accept`),
  /** Receiver declines or sender cancels. */
  decline: (id: string) => post<{ message: string }>(`/friends/requests/${encodeURIComponent(id)}/decline`),
  unfriend: (householdId: string) => request<{ message: string }>(`/friends/${encodeURIComponent(householdId)}`, { method: 'DELETE' }),
  getCode: () => request<{ code: string; link: string }>('/friends/code'),
  /** Works without login. */
  previewLink: (code: string) => request<LinkPreview>(`/friends/link/${encodeURIComponent(code)}`),
  connectByLink: (code: string) =>
    post<{ friend: { householdId: string; householdName: string; members: FriendMember[] } }>(`/friends/link/${encodeURIComponent(code)}`),
  recipes: (householdId: string, limit: number, offset: number) =>
    request<FriendRecipes>(`/friends/${encodeURIComponent(householdId)}/recipes?limit=${limit}&offset=${offset}`)
}

/** "@a, @b" */
export const formatMembers = (members: FriendMember[]) => members.map(m => `@${m.username}`).join(', ')
