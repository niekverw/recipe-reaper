import { screen, fireEvent, act, cleanup } from '@testing-library/react'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import UsernameRow from '../components/settings/UsernameRow'
import { renderWithProviders } from '../test/renderWithProviders'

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
const saveButton = () => screen.getByRole('button', { name: 'Save' })

/** Renders the row and opens its editor */
function renderOpen() {
  renderWithProviders(<UsernameRow />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit username' }))
}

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

describe('UsernameRow', () => {
  it('shows the current username and does not check or allow saving it', async () => {
    renderOpen()
    expect(input().value).toBe('grim-garlic-13')
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(mockCheck).not.toHaveBeenCalled()
    expect(saveButton()).toBeDisabled()
    expect(screen.getByText('This is your current username')).toBeInTheDocument()
  })

  it('debounces availability checks: one request for fast typing', async () => {
    mockCheck.mockResolvedValue({ available: true })
    renderOpen()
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
    renderOpen()
    await typeName('taken-name')
    expect(screen.getByText('That username is already taken')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('ignores a stale response that arrives after a newer one', async () => {
    let resolveFirst!: (v: unknown) => void
    mockCheck
      .mockImplementationOnce(() => new Promise(r => { resolveFirst = r }))
      .mockResolvedValueOnce({ available: false, reason: 'That username is already taken' })
    renderOpen()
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
    renderOpen()
    await typeName('abcd')
    expect(saveButton()).toBeEnabled()
    fireEvent.change(input(), { target: { value: 'abcde' } })
    expect(saveButton()).toBeDisabled()
    expect(screen.getByText('Checking...')).toBeInTheDocument()
  })

  it('dice button fills the field with a suggestion', async () => {
    mockSuggest.mockResolvedValue({ username: 'cursed-ramen-666' })
    mockCheck.mockResolvedValue({ available: true })
    renderOpen()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Suggest a random username' })) })
    expect(input().value).toBe('cursed-ramen-666')
    await act(async () => { await vi.advanceTimersByTimeAsync(450) })
    expect(mockCheck).toHaveBeenCalledWith('cursed-ramen-666')
    expect(saveButton()).toBeEnabled()
  })

  it('saves, then refreshes the auth user so the change shows without a reload', async () => {
    mockCheck.mockResolvedValue({ available: true })
    mockChange.mockResolvedValue({ username: 'new-name', user: {} })
    renderOpen()
    await typeName('New-Name')
    await act(async () => { fireEvent.click(saveButton()) })
    expect(mockChange).toHaveBeenCalledWith('new-name')
    expect(mockRefreshUser).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Username saved')).toBeInTheDocument()
    // the editor closes and focus returns to the Edit action
    expect(screen.queryByLabelText('Username', { selector: 'input' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit username' })).toHaveFocus()
  })

  it('shows the server error when saving fails (e.g. taken in a race)', async () => {
    mockCheck.mockResolvedValue({ available: true })
    mockChange.mockRejectedValue(new Error('That username is already taken'))
    renderOpen()
    await typeName('racey-name')
    await act(async () => { fireEvent.click(saveButton()) })
    expect(screen.getAllByText('That username is already taken').length).toBeGreaterThan(0)
    expect(mockRefreshUser).not.toHaveBeenCalled()
    expect(input()).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows the username as text with an Edit action, not as a field', () => {
    renderWithProviders(<UsernameRow />)
    expect(screen.getByText('@grim-garlic-13')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Suggest a random username' })).not.toBeInTheDocument()
  })

  it('focuses the field when opened; Escape and Cancel discard the change', async () => {
    renderOpen()
    expect(input()).toHaveFocus()
    fireEvent.change(input(), { target: { value: 'something-else' } })
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit username' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Edit username' }))
    expect(input().value).toBe('grim-garlic-13')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(mockChange).not.toHaveBeenCalled()
  })

  it('can open straight into the editor (link from the Friends tab)', () => {
    renderWithProviders(<UsernameRow startEditing />)
    expect(input()).toHaveFocus()
  })
})

describe('UsernameRow accessibility', () => {
  it('aria-describedby on the input only references ids that exist', () => {
    renderOpen()
    const ids = (input().getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) expect(document.getElementById(id)).not.toBeNull()
  })
})
