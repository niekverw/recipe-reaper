import { screen, fireEvent, cleanup } from '@testing-library/react'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import EmailRow from '../components/settings/EmailRow'
import { renderWithProviders } from '../test/renderWithProviders'
import { clickSave as save } from '../test/rowHelpers'

const { mockChangeEmail, mockRefreshUser, authState } = vi.hoisted(() => ({
  mockChangeEmail: vi.fn(),
  mockRefreshUser: vi.fn(),
  authState: { user: { id: 'u1', username: 'ann', email: null } as Record<string, unknown> }
}))

vi.mock('../services/usersApi', () => ({ usersApi: { changeEmail: mockChangeEmail } }))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, refreshUser: mockRefreshUser })
}))

const input = () => screen.getByLabelText('Email') as HTMLInputElement
const password = () => screen.getByLabelText('Current password') as HTMLInputElement
const type = (v: string, pw = 'secret1') => {
  fireEvent.change(input(), { target: { value: v } })
  if (screen.queryByLabelText('Current password')) fireEvent.change(password(), { target: { value: pw } })
}

beforeEach(() => {
  vi.clearAllMocks()
  authState.user = { id: 'u1', username: 'ann', email: null, hasPassword: true }
  mockRefreshUser.mockResolvedValue(undefined)
  mockChangeEmail.mockResolvedValue({ user: {} })
})
afterEach(() => cleanup())

describe('EmailRow', () => {
  it('shows a not-set hint with an Add action when there is no email', () => {
    renderWithProviders(<EmailRow />)
    expect(screen.getByText(/Not set\. Add one to be able to reset your password/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add email' })).toBeInTheDocument()
  })

  it('adds an email, lowercased', async () => {
    renderWithProviders(<EmailRow />)
    fireEvent.click(screen.getByRole('button', { name: 'Add email' }))
    type(' Ann@Example.com ')
    await save()
    expect(mockChangeEmail).toHaveBeenCalledWith('ann@example.com', 'secret1')
    expect(mockRefreshUser).toHaveBeenCalled()
  })

  it('rejects an invalid email without calling the server', async () => {
    renderWithProviders(<EmailRow />)
    fireEvent.click(screen.getByRole('button', { name: 'Add email' }))
    type('nope')
    await save()
    expect(input()).toHaveAccessibleDescription('Please enter a valid email address')
    expect(mockChangeEmail).not.toHaveBeenCalled()
  })

  it('removes the email when saved empty', async () => {
    authState.user = { id: 'u1', username: 'ann', email: 'a@b.co', hasPassword: true }
    renderWithProviders(<EmailRow />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit email' }))
    type('')
    await save()
    expect(mockChangeEmail).toHaveBeenCalledWith(null, 'secret1')
  })

  it('shows the server error and keeps the editor open', async () => {
    mockChangeEmail.mockRejectedValue(new Error('That email is already in use'))
    renderWithProviders(<EmailRow />)
    fireEvent.click(screen.getByRole('button', { name: 'Add email' }))
    type('a@b.co')
    await save()
    expect(input()).toHaveAccessibleDescription('That email is already in use')
  })

  it('asks for the current password before saving', async () => {
    renderWithProviders(<EmailRow />)
    fireEvent.click(screen.getByRole('button', { name: 'Add email' }))
    fireEvent.change(input(), { target: { value: 'a@b.co' } })
    await save()
    expect(password()).toHaveAccessibleDescription('Enter your current password')
    expect(mockChangeEmail).not.toHaveBeenCalled()
  })

  it('shows a wrong-password error under the password field', async () => {
    mockChangeEmail.mockRejectedValue(new Error('Current password is incorrect'))
    renderWithProviders(<EmailRow />)
    fireEvent.click(screen.getByRole('button', { name: 'Add email' }))
    type('a@b.co', 'wrong')
    await save()
    expect(password()).toHaveAccessibleDescription('Current password is incorrect')
    expect(password()).toHaveFocus()
  })

  it('does not ask for a password when the account has none', async () => {
    authState.user = { id: 'u1', username: 'ann', email: null, hasPassword: false }
    renderWithProviders(<EmailRow />)
    fireEvent.click(screen.getByRole('button', { name: 'Add email' }))
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    type('a@b.co')
    await save()
    expect(mockChangeEmail).toHaveBeenCalledWith('a@b.co', undefined)
  })

  it('is read-only for Google-linked accounts', () => {
    authState.user = { id: 'u1', username: 'ann', email: 'a@gmail.com', googleId: 'g1', hasPassword: false }
    renderWithProviders(<EmailRow />)
    expect(screen.getByText('a@gmail.com')).toBeInTheDocument()
    expect(screen.getByText(/can't be changed/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /email/i })).not.toBeInTheDocument()
  })
})
