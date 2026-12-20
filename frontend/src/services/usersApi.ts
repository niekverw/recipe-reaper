import type { User } from '../types/user'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

export interface UsernameAvailability {
  available: boolean
  reason?: string
  /** True when the checked name is the user's own current name */
  current?: boolean
}

async function request<T>(path: string, init: RequestInit, fallbackError: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, { credentials: 'include', ...init })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error?.message || fallbackError)
  }
  return data as T
}

export const usersApi = {
  checkUsername: (username: string) =>
    request<UsernameAvailability>(
      `/users/username-available?u=${encodeURIComponent(username)}`, {}, 'Could not check that username'
    ),

  suggestUsername: () =>
    request<{ username: string }>('/users/username-suggestion', {}, 'Could not get a suggestion'),

  changeDisplayName: (displayName: string) =>
    request<{ displayName: string; user: User }>(
      '/users/me/display-name',
      { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName }) },
      'Could not save your name'
    ),

  /** `currentPassword` is required for accounts that have a password. */
  changeEmail: (email: string | null, currentPassword?: string) =>
    request<{ user: User }>(
      '/users/me/email',
      { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, currentPassword }) },
      'Could not save your email'
    ),

  changeUsername: (username: string) =>
    request<{ username: string; user: User }>(
      '/users/me/username',
      { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) },
      'Could not update your username'
    )
}
