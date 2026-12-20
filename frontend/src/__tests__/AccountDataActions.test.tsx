import { screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { ApiError } from '../offline/errors'
import AccountDataActions from '../components/settings/AccountDataActions'
import { renderWithProviders } from '../test/renderWithProviders'

const { mockDelete, mockExport, mockGoogle, authState } = vi.hoisted(() => ({
  mockGoogle: vi.fn(),
  mockDelete: vi.fn(),
  mockExport: vi.fn(),
  authState: { user: { id: 'u1', username: 'grim-garlic-13', hasPassword: true } as Record<string, unknown>, household: null as Record<string, unknown> | null }
}))

vi.mock('../services/usersApi', () => ({ usersApi: { exportData: mockExport } }))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, household: authState.household, deleteAccount: mockDelete })
}))
vi.mock('../utils/googleAuth', () => ({ startGoogleSignIn: mockGoogle }))

const open = () => {
  renderWithProviders(<MemoryRouter><AccountDataActions /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
}
const usernameInput = () => screen.getByLabelText(/Type your username/) as HTMLInputElement
const deleteButton = () => screen.getByRole('button', { name: 'Delete forever' })

beforeEach(() => {
  vi.clearAllMocks()
  authState.user = { id: 'u1', username: 'grim-garlic-13', hasPassword: true }
  authState.household = null
  // jsdom has no <dialog> modal support
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(cleanup)

describe('AccountDataActions', () => {
  it('downloads the export', async () => {
    mockExport.mockResolvedValue(undefined)
    renderWithProviders(<MemoryRouter><AccountDataActions /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Download my data' }))
    await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1))
  })

  it('shows an error when the export fails', async () => {
    mockExport.mockRejectedValue(new Error('Too many requests'))
    renderWithProviders(<MemoryRouter><AccountDataActions /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Download my data' }))
    expect(await screen.findByText('Too many requests')).toBeInTheDocument()
  })

  it('explains what is deleted and keeps the button disabled until username and password are entered', () => {
    open()
    expect(screen.getByText(/Recipes friends saved from you stay with them/)).toBeInTheDocument()
    expect(deleteButton()).toBeDisabled()
    fireEvent.change(usernameInput(), { target: { value: 'wrong' } })
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'secret' } })
    expect(deleteButton()).toBeDisabled()
    fireEvent.change(usernameInput(), { target: { value: 'grim-garlic-13' } })
    expect(deleteButton()).toBeEnabled()
  })

  it('calls deleteAccount with username and password', async () => {
    mockDelete.mockResolvedValue(undefined)
    open()
    fireEvent.change(usernameInput(), { target: { value: 'grim-garlic-13' } })
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'secret' } })
    fireEvent.click(deleteButton())
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('grim-garlic-13', 'secret'))
  })

  it('omits the password for accounts without one', async () => {
    authState.user = { id: 'u1', username: 'grim-garlic-13', hasPassword: false }
    mockDelete.mockResolvedValue(undefined)
    open()
    expect(screen.queryByLabelText('Current password')).toBeNull()
    fireEvent.change(usernameInput(), { target: { value: 'grim-garlic-13' } })
    fireEvent.click(deleteButton())
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('grim-garlic-13', undefined))
  })

  it('shows the server error and stays open when deletion fails', async () => {
    mockDelete.mockRejectedValue(new Error('Current password is incorrect'))
    open()
    fireEvent.change(usernameInput(), { target: { value: 'grim-garlic-13' } })
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'nope' } })
    fireEvent.click(deleteButton())
    expect(await screen.findByText('Current password is incorrect')).toBeInTheDocument()
    expect(deleteButton()).toBeEnabled()
  })

  it('mentions household loss only when the household has other members', () => {
    open()
    expect(screen.queryByText(/Your household loses access/)).toBeNull()
    cleanup()
    authState.household = { id: 'h1', members: [{ id: 'u1' }, { id: 'u2' }] }
    open()
    expect(screen.getByText(/Your household loses access to your recipes/)).toBeInTheDocument()
  })

  it('offers a Google re-sign-in when the server asks for it', async () => {
    authState.user = { id: 'u1', username: 'grim-garlic-13', hasPassword: false }
    mockDelete.mockRejectedValue(new ApiError('Please sign in with Google again to delete your account', 403, 'REAUTH_REQUIRED'))
    open()
    fireEvent.change(usernameInput(), { target: { value: 'grim-garlic-13' } })
    fireEvent.click(deleteButton())
    expect(await screen.findByText(/sign in with Google again to delete/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google again' }))
    expect(mockGoogle).toHaveBeenCalledTimes(1)
  })
})
