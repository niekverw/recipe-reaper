const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

async function post(path: string, body: unknown, fallbackError: string): Promise<{ message?: string }> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error?.message || fallbackError)
  }
  return data
}

export const passwordApi = {
  requestReset: (email: string) =>
    post('/auth/forgot-password', { email }, 'Could not send the reset email. Please try again.'),

  resetPassword: (token: string, password: string) =>
    post('/auth/reset-password', { token, password }, 'Could not reset your password. Please try again.'),

  changePassword: (currentPassword: string | undefined, newPassword: string) =>
    post('/auth/change-password', { currentPassword, newPassword }, 'Could not update your password. Please try again.')
}

export const MIN_PASSWORD_LENGTH = 6
