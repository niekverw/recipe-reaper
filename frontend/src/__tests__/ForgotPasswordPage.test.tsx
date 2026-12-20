import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import ForgotPasswordPage from '../pages/ForgotPasswordPage'

const { requestReset } = vi.hoisted(() => ({ requestReset: vi.fn() }))
vi.mock('../services/passwordApi', () => ({ passwordApi: { requestReset } }))

beforeEach(() => requestReset.mockReset().mockResolvedValue({}))

describe('ForgotPasswordPage', () => {
  it('says accounts without an email cannot be recovered', () => {
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
    expect(screen.getByText("Accounts without an email can't be recovered here.")).toBeInTheDocument()
  })

  it('rejects a username without calling the server, and sends a normalized email', async () => {
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email'), 'ghoul')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText('Please enter a valid email address')).toBeInTheDocument()
    expect(requestReset).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText('Email'))
    await userEvent.type(screen.getByLabelText('Email'), ' A@B.co ')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(requestReset).toHaveBeenCalledWith('a@b.co')
  })
})
