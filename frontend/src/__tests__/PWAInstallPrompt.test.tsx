import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, beforeEach, describe, it, expect } from 'vitest'
import PWAInstallPrompt from '../components/PWAInstallPrompt'

const state = vi.hoisted(() => ({ mobile: true, user: { id: 'u1' } as unknown, recordVisit: vi.fn() }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('../pwa/installInstructions', () => ({
  isChromeLike: () => false,
  getInstallInstructions: () => ({ title: 'Add to Home Screen', steps: ['Tap Share'] }),
}))
vi.mock('../pwa/installPrompt', () => ({
  subscribe: () => () => {},
  getDeferredPrompt: () => null,
  clearDeferredPrompt: () => {},
  dismiss: () => {},
  shouldShowInstallPrompt: () => true,
  recordVisit: () => state.recordVisit(),
  isMobileDevice: () => state.mobile,
}))

beforeEach(() => {
  state.mobile = true
  state.user = { id: 'u1' }
  state.recordVisit.mockClear()
})

const renderIt = () => render(<MemoryRouter><PWAInstallPrompt /></MemoryRouter>)

describe('PWAInstallPrompt manual steps', () => {
  it('shows on phones and tablets', () => {
    renderIt()
    expect(screen.getByText('To install Recipe Reaper:')).toBeInTheDocument()
  })

  it('does not show on desktop', () => {
    state.mobile = false
    renderIt()
    expect(screen.queryByText('To install Recipe Reaper:')).not.toBeInTheDocument()
  })
})

describe('PWAInstallPrompt visit recording', () => {
  it('records a visit only when signed in, once per app load', async () => {
    vi.resetModules() // fresh once-per-load guard
    const { default: Fresh } = await import('../components/PWAInstallPrompt')
    const view = (el: React.ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>)
    state.user = null
    view(<Fresh />).unmount()
    expect(state.recordVisit).not.toHaveBeenCalled()
    state.user = { id: 'u1' }
    view(<Fresh />).unmount()
    view(<Fresh />)
    expect(state.recordVisit).toHaveBeenCalledTimes(1)
  })
})
