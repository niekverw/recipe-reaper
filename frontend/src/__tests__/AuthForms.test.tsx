import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import LoginForm from '../components/auth/LoginForm'
import RegisterForm from '../components/auth/RegisterForm'

const { register, login, auth } = vi.hoisted(() => ({ register: vi.fn(), login: vi.fn(), auth: { googleEnabled: true as boolean | undefined } }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ register, login, ...auth }) }))

const { suggest, check } = vi.hoisted(() => ({ suggest: vi.fn(), check: vi.fn() }))
vi.mock('../services/usersApi', () => ({ usersApi: { suggestUsername: suggest, checkUsername: check } }))

beforeEach(() => {
  suggest.mockReset().mockRejectedValue(new Error('no suggestion'))
  check.mockReset().mockResolvedValue({ available: true })
  register.mockReset().mockResolvedValue(undefined)
  login.mockReset().mockResolvedValue(undefined)
  auth.googleEnabled = true
})

describe('RegisterForm', () => {
  const fill = async (username: string, password = 'secret1', confirm = password) => {
    await userEvent.type(screen.getByLabelText('Username'), username)
    await userEvent.type(screen.getByLabelText('Password'), password)
    await userEvent.type(screen.getByLabelText('Confirm Password'), confirm)
  }
  const submit = () => userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

  it('registers with just username and password', async () => {
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    await fill('Ghoul_One')
    await submit()
    expect(register).toHaveBeenCalledWith({ username: 'ghoul_one', password: 'secret1', email: '', displayName: '' })
  })

  it('sends the optional email and name', async () => {
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    await fill('ghoul')
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.co')
    await userEvent.type(screen.getByLabelText('Name'), 'Gus')
    await submit()
    expect(register).toHaveBeenCalledWith({ username: 'ghoul', password: 'secret1', email: 'a@b.co', displayName: 'Gus' })
  })

  it('marks the username for password managers and explains the optional fields', () => {
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    expect(screen.getByLabelText('Username')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByText('Optional')).toBeInTheDocument()
    expect(screen.getByText(/a forgotten password can't be recovered/)).toBeInTheDocument()
    expect(screen.getByText('Shown next to your @username to friends.')).toBeInTheDocument()
  })

  it.each([
    ['', 'Username is required'],
    ['ab', 'Username must be 3 to 24 characters'],
    ['bad name', 'Use only lowercase letters'],
  ])('rejects username %j', async (name, message) => {
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    if (name) await userEvent.type(screen.getByLabelText('Username'), name)
    await userEvent.type(screen.getByLabelText('Password'), 'secret1')
    await userEvent.type(screen.getByLabelText('Confirm Password'), 'secret1')
    await submit()
    expect((await screen.findAllByText(new RegExp(message))).length).toBeGreaterThan(0)
    expect(register).not.toHaveBeenCalled()
  })

  it('prefills a suggested username that the user can still replace', async () => {
    suggest.mockResolvedValue({ username: 'cursed-ramen-666' })
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    await waitFor(() => expect(screen.getByLabelText('Username')).toHaveValue('cursed-ramen-666'))
    await userEvent.clear(screen.getByLabelText('Username'))
    await userEvent.type(screen.getByLabelText('Username'), 'mine')
    expect(screen.getByLabelText('Username')).toHaveValue('mine')
  })

  it('does not overwrite a username typed before the suggestion arrives', async () => {
    let resolve!: (v: { username: string }) => void
    suggest.mockReturnValue(new Promise(r => { resolve = r }))
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Username'), 'mine')
    resolve({ username: 'late-suggestion' })
    await waitFor(() => expect(check).toHaveBeenCalledWith('mine'))
    expect(screen.getByLabelText('Username')).toHaveValue('mine')
  })

  it('checks availability live and shows the result', async () => {
    check.mockResolvedValue({ available: false, reason: 'That username is already taken' })
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Username'), 'taken')
    expect(await screen.findByText('That username is already taken')).toBeInTheDocument()
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('rejects an invalid email, short password and mismatch', async () => {
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    await fill('ghoul', 'secret1', 'other12')
    await submit()
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Email'), 'nope')
    await submit()
    expect(await screen.findByText('Please enter a valid email address')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it('shows the server error, e.g. a taken username', async () => {
    register.mockRejectedValue(new Error('Username is taken'))
    render(<MemoryRouter><RegisterForm /></MemoryRouter>)
    await fill('ghoul')
    await submit()
    expect(await screen.findByText('Username is taken')).toBeInTheDocument()
  })
})

describe('LoginForm', () => {
  it('signs in with a username or email as identifier', async () => {
    render(<MemoryRouter><LoginForm /></MemoryRouter>)
    const field = screen.getByLabelText('Username or email')
    expect(field).toHaveAttribute('type', 'text')
    expect(field).toHaveAttribute('autocomplete', 'username')
    await userEvent.type(field, 'ghoul')
    await userEvent.type(screen.getByLabelText('Password'), 'secret1')
    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(login).toHaveBeenCalledWith({ identifier: 'ghoul', password: 'secret1' })
  })
})

describe('LoginForm Google button', () => {
  const show = () => render(<MemoryRouter><LoginForm /></MemoryRouter>)

  it.each([true, undefined])('is shown when googleEnabled is %s', value => {
    auth.googleEnabled = value
    show()
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument()
  })

  it('is hidden, with its divider, when the server has no Google sign-in', () => {
    auth.googleEnabled = false
    show()
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument()
    expect(screen.queryByText('Or continue with')).not.toBeInTheDocument()
  })
})
