import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { render } from '@testing-library/react'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import InstallAppRow from '../components/settings/InstallAppRow'

const state = vi.hoisted(() => ({ standalone: false, mobile: true, deferred: null as unknown, clear: vi.fn() }))
vi.mock('../pwa/installPrompt', () => ({
  subscribe: () => () => {},
  getDeferredPrompt: () => state.deferred,
  clearDeferredPrompt: () => state.clear(),
  isStandalone: () => state.standalone,
  isMobileDevice: () => state.mobile,
}))

beforeEach(() => {
  state.standalone = false
  state.mobile = true
  state.deferred = null
  state.clear.mockClear()
})

describe('InstallAppRow', () => {
  it('is hidden when already installed', () => {
    state.standalone = true
    const { container } = render(<InstallAppRow />)
    expect(container).toBeEmptyDOMElement()
  })

  it('is hidden on desktop', () => {
    state.mobile = false
    const { container } = render(<InstallAppRow />)
    expect(container).toBeEmptyDOMElement()
  })

  it('offers an Install action when a deferred prompt exists', async () => {
    const prompt = vi.fn().mockResolvedValue(undefined)
    state.deferred = { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) }
    render(<InstallAppRow />)
    await userEvent.click(screen.getByRole('button', { name: 'Install' }))
    expect(prompt).toHaveBeenCalled()
    await vi.waitFor(() => expect(state.clear).toHaveBeenCalled())
  })

  it('clears the deferred prompt when prompt() rejects', async () => {
    const prompt = vi.fn().mockRejectedValue(new Error('nope'))
    state.deferred = { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) }
    render(<InstallAppRow />)
    await userEvent.click(screen.getByRole('button', { name: 'Install' }))
    await vi.waitFor(() => expect(state.clear).toHaveBeenCalled())
  })

  it('shows manual steps otherwise', async () => {
    render(<InstallAppRow />)
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show install steps' }))
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
  })
})
