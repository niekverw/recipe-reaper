import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import ResetPasswordPage from '../pages/ResetPasswordPage'
import PasswordSection from '../components/settings/PasswordSection'

const { mockReset, mockChange, mockRefreshUser, authState } = vi.hoisted(() => ({
  mockReset: vi.fn(),
  mockChange: vi.fn(),
  mockRefreshUser: vi.fn(),
  authState: { user: { id: 'u1', email: 'a@example.com', hasPassword: true } as Record<string, unknown> }
}))

vi.mock('../services/passwordApi', () => ({
  MIN_PASSWORD_LENGTH: 6,
  passwordApi: {
    requestReset: vi.fn(),
    resetPassword: mockReset,
    changePassword: mockChange
  }
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, refreshUser: mockRefreshUser })
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

function fill(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

beforeEach(() => {
  vi.clearAllMocks()
  authState.user = { id: 'u1', email: 'a@example.com', hasPassword: true }
})
afterEach(() => cleanup())

describe('ResetPasswordPage', () => {
  const renderPage = (url: string) =>
    render(<MemoryRouter initialEntries={[url]}><ResetPasswordPage /></MemoryRouter>)

  it('explains when the link has no token', () => {
    renderPage('/reset-password')
    expect(screen.getByText(/reset link is incomplete/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
  })

  it('does not submit when the passwords differ', async () => {
    renderPage('/reset-password?token=abc')
    fill('New password', 'secret123')
    fill('Confirm new password', 'secret124')
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(await screen.findByText("The passwords don't match")).toBeInTheDocument()
    expect(mockReset).not.toHaveBeenCalled()
  })

  it('resets and goes to the login page', async () => {
    mockReset.mockResolvedValue({})
    renderPage('/reset-password?token=abc')
    fill('New password', 'secret123')
    fill('Confirm new password', 'secret123')
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/login?reset=success', { replace: true }))
    expect(mockReset).toHaveBeenCalledWith('abc', 'secret123')
  })

  it('shows the server error for an expired link', async () => {
    mockReset.mockRejectedValue(new Error('This reset link is invalid or has expired.'))
    renderPage('/reset-password?token=abc')
    fill('New password', 'secret123')
    fill('Confirm new password', 'secret123')
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(await screen.findByText(/invalid or has expired/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument()
  })
})

describe('Settings PasswordSection', () => {
  it('asks for the current password and sends it', async () => {
    mockChange.mockResolvedValue({})
    render(<PasswordSection />)
    expect(screen.getByRole('heading', { name: 'Change password' })).toBeInTheDocument()
    fill('Current password', 'old-pass')
    fill('New password', 'new-pass-1')
    fill('Confirm new password', 'new-pass-1')
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText(/Password updated/)).toBeInTheDocument()
    expect(mockChange).toHaveBeenCalledWith('old-pass', 'new-pass-1')
    expect(mockRefreshUser).toHaveBeenCalled()
  })

  it('lets a Google-only user set a password without a current one', async () => {
    authState.user = { id: 'u1', email: 'a@example.com', hasPassword: false }
    mockChange.mockResolvedValue({})
    render(<PasswordSection />)
    expect(screen.getByRole('heading', { name: 'Set a password' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    fill('New password', 'new-pass-1')
    fill('Confirm new password', 'new-pass-1')
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }))
    await waitFor(() => expect(mockChange).toHaveBeenCalledWith(undefined, 'new-pass-1'))
  })

  it('shows a wrong-current-password error', async () => {
    mockChange.mockRejectedValue(new Error('Current password is incorrect'))
    render(<PasswordSection />)
    fill('Current password', 'nope')
    fill('New password', 'new-pass-1')
    fill('Confirm new password', 'new-pass-1')
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Current password is incorrect')).toBeInTheDocument()
  })
})
