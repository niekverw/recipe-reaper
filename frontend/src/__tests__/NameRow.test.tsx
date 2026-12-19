import { screen, fireEvent, act, cleanup } from '@testing-library/react'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import NameRow from '../components/settings/NameRow'
import { renderWithProviders } from '../test/renderWithProviders'

const { mockChangeName, mockRefreshUser, authState } = vi.hoisted(() => ({
  mockChangeName: vi.fn(),
  mockRefreshUser: vi.fn(),
  authState: { user: { id: 'u1', displayName: 'Niek Verweij' } as Record<string, unknown> }
}))

vi.mock('../services/usersApi', () => ({
  MAX_DISPLAY_NAME_LENGTH: 50,
  usersApi: { changeDisplayName: mockChangeName }
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, refreshUser: mockRefreshUser })
}))

const input = () => screen.getByLabelText('Name') as HTMLInputElement
const edit = () => screen.getByRole('button', { name: 'Edit name' })
const open = () => { renderWithProviders(<NameRow />); fireEvent.click(edit()) }
const save = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })) }) }

beforeEach(() => {
  vi.clearAllMocks()
  authState.user = { id: 'u1', displayName: 'Niek Verweij' }
  mockRefreshUser.mockResolvedValue(undefined)
})
afterEach(() => cleanup())

describe('NameRow', () => {
  it('shows the name as text with a quiet Edit action', () => {
    renderWithProviders(<NameRow />)
    expect(screen.getByText('Niek Verweij')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(edit()).toHaveTextContent('Edit')
  })

  it('opens with the current name focused and says who sees it', () => {
    open()
    expect(input()).toHaveFocus()
    expect(input().value).toBe('Niek Verweij')
    expect(screen.getByText('Your housemates and friends see this name.')).toBeInTheDocument()
  })

  it('saves the trimmed name, refreshes the user and closes with focus back on Edit', async () => {
    mockChangeName.mockResolvedValue({ displayName: 'Niek V', user: {} })
    open()
    fireEvent.change(input(), { target: { value: '  Niek   V ' } })
    await save()
    expect(mockChangeName).toHaveBeenCalledWith('Niek V')
    expect(mockRefreshUser).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(edit()).toHaveFocus()
    expect(screen.getByText('Name saved')).toBeInTheDocument()
  })

  it('shows an empty name error in place without calling the server', async () => {
    open()
    fireEvent.change(input(), { target: { value: '   ' } })
    await save()
    expect(input()).toHaveAccessibleDescription('Enter your name')
    expect(input()).toHaveAttribute('aria-invalid', 'true')
    expect(input()).toHaveAccessibleDescription('Enter your name')
    expect(mockChangeName).not.toHaveBeenCalled()
  })

  it('rejects a name over 50 characters', async () => {
    open()
    fireEvent.change(input(), { target: { value: 'x'.repeat(51) } })
    await save()
    expect(input()).toHaveAccessibleDescription('Use at most 50 characters')
    expect(mockChangeName).not.toHaveBeenCalled()
  })

  it('keeps the editor open with the server error and the typed text', async () => {
    mockChangeName.mockRejectedValue(new Error('Name contains characters that are not allowed'))
    open()
    fireEvent.change(input(), { target: { value: 'Ann' } })
    await save()
    expect(input()).toHaveAccessibleDescription('Name contains characters that are not allowed')
    expect(input().value).toBe('Ann')
    expect(input()).toHaveFocus()
    expect(mockRefreshUser).not.toHaveBeenCalled()
    // typing clears the error
    fireEvent.change(input(), { target: { value: 'Anna' } })
    expect(input()).toHaveAccessibleDescription('Your housemates and friends see this name.')
  })

  it('an unchanged name just closes', async () => {
    open()
    await save()
    expect(mockChangeName).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('Escape cancels without saving', () => {
    open()
    fireEvent.change(input(), { target: { value: 'Other' } })
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByText('Niek Verweij')).toBeInTheDocument()
    expect(edit()).toHaveFocus()
    expect(mockChangeName).not.toHaveBeenCalled()
  })
})
