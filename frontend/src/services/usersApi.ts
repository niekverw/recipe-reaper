import type { User } from '../types/user'
import { ApiError } from '../offline/errors'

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
    throw new ApiError(data.error?.message || fallbackError, response.status, data.error?.code)
  }
  return data as T
}

/** Fetches the personal-data export and hands it to the browser as a file download. */
async function downloadExport(): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/users/me/export`, { credentials: 'include' })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error?.message || 'Could not download your data')
  }
  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'recipe-reaper-data.json'
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoking right away can cancel the download in Safari/iOS
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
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
    ),

  /** `currentPassword` is required for accounts that have a password. */
  deleteAccount: async (confirmUsername: string, currentPassword?: string): Promise<void> => {
    try {
      await request<void>(
        '/users/me',
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmUsername, ...(currentPassword !== undefined && { currentPassword }) })
        },
        'Could not delete your account'
      )
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) throw err
      // Signed out: either an earlier attempt deleted the account and its response got lost, or the session just
      // expired. Only a username that is free again proves the account is gone.
      const gone = await usersApi.checkUsername(confirmUsername).then(r => r.available, () => false)
      if (!gone) throw new ApiError('Your session has ended. Reload the page, sign in again and retry.', 401)
    }
  },

  exportData: downloadExport
}
