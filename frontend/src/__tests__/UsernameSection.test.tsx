import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import UsernameSection from '../components/settings/UsernameSection'

const { mockCheck, mockSuggest, mockChange, mockRefreshUser, authState } = vi.hoisted(() => ({
  mockCheck: vi.fn(),
  mockSuggest: vi.fn(),
  mockChange: vi.fn(),
  mockRefreshUser: vi.fn(),
  authState: { user: { id: 'u1', username: 'grim-garlic-13' } as Record<string, unknown> }
}))

vi.mock('../services/usersApi', () => ({
  usersApi: { checkUsername: mockCheck, suggestUsername: mockSuggest, changeUsername: mockChange }
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, refreshUser: mockRefreshUser })
}))

const input = () => screen.getByLabelText('Username', { selector: 'input' }) as HTMLInputElement
const saveButton = () => screen.getByRole('button', { name: 'Save username' })

async function typeName(value: string) {
  fireEvent.change(input(), { target: { value } })
  await act(async () => { await vi.advanceTimersByTimeAsync(450) })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  authState.user = { id: 'u1', username: 'grim-garlic-13' }
  mockRefreshUser.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('UsernameSection', () => {
  it('shows the current username and does not check or allow saving it', async () => {
    render(<UsernameSection />)
    expect(input().value).toBe('grim-garlic-13')
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(mockCheck).not.toHaveBeenCalled()
    expect(saveButton()).toBeDisabled()
    expect(screen.getByText('This is your current username')).toBeInTheDocument()
  })

  it('debounces availability checks: one request for fast typing', async () => {
    mockCheck.mockResolvedValue({ available: true })
    render(<UsernameSection />)
    fireEvent.change(input(), { target: { value: 'ab' } })
    fireEvent.change(input(), { target: { value: 'abc' } })
    fireEvent.change(input(), { target: { value: 'abcd' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(450) })
    expect(mockCheck).toHaveBeenCalledTimes(1)
    expect(mockCheck).toHaveBeenCalledWith('abcd')
    expect(screen.getByText('Available')).toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it('shows the reason when a name is not available and blocks saving', async () => {
    mockCheck.mockResolvedValue({ available: false, reason: 'That username is already taken' })
    render(<UsernameSection />)
    await typeName('taken-name')
    expect(screen.getByText('That username is already taken')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('ignores a stale response that arrives after a newer one', async () => {
    let resolveFirst!: (v: unknown) => void
    mockCheck
      .mockImplementationOnce(() => new Promise(r => { resolveFirst = r }))
      .mockResolvedValueOnce({ available: false, reason: 'That username is already taken' })
    render(<UsernameSection />)
    await typeName('first-name')
    await typeName('second-name')
    expect(screen.getByText('That username is already taken')).toBeInTheDocument()
    await act(async () => { resolveFirst({ available: true }) })
    expect(screen.getByText('That username is already taken')).toBeInTheDocument()
    expect(screen.queryByText('Available')).not.toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('keeps Save disabled while the typed name has not been checked yet', async () => {
    mockCheck.mockResolvedValue({ available: true })
    render(<UsernameSection />)
    await typeName('abcd')
    expect(saveButton()).toBeEnabled()
    fireEvent.change(input(), { target: { value: 'abcde' } })
    expect(saveButton()).toBeDisabled()
    expect(screen.getByText('Checking...')).toBeInTheDocument()
  })

  it('dice button fills the field with a suggestion', async () => {
    mockSuggest.mockResolvedValue({ username: 'cursed-ramen-666' })
    mockCheck.mockResolvedValue({ available: true })
    render(<UsernameSection />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Suggest a random username' })) })
    expect(input().value).toBe('cursed-ramen-666')
    await act(async () => { await vi.advanceTimersByTimeAsync(450) })
    expect(mockCheck).toHaveBeenCalledWith('cursed-ramen-666')
    expect(saveButton()).toBeEnabled()
  })

  it('saves, then refreshes the auth user so the change shows without a reload', async () => {
    mockCheck.mockResolvedValue({ available: true })
    mockChange.mockResolvedValue({ username: 'new-name', user: {} })
    render(<UsernameSection />)
    await typeName('New-Name')
    await act(async () => { fireEvent.click(saveButton()) })
    expect(mockChange).toHaveBeenCalledWith('new-name')
    expect(mockRefreshUser).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Username updated')).toBeInTheDocument()
  })

  it('shows the server error when saving fails (e.g. taken in a race)', async () => {
    mockCheck.mockResolvedValue({ available: true })
    mockChange.mockRejectedValue(new Error('That username is already taken'))
    render(<UsernameSection />)
    await typeName('racey-name')
    await act(async () => { fireEvent.click(saveButton()) })
    expect(screen.getAllByText('That username is already taken').length).toBeGreaterThan(0)
    expect(mockRefreshUser).not.toHaveBeenCalled()
  })
})
