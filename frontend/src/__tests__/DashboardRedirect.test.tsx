import { render, screen, waitFor } from '@testing-library/react'
import { vi, it, expect } from 'vitest'
import App from '../App'

// Only the routing is under test: stub the pages and the shell around them
vi.mock('../contexts/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ user: null, household: null, isLoading: false, refreshUser: vi.fn() })
}))
vi.mock('../pages/RecipesPage', () => ({ default: () => <h1>recipes home</h1> }))
vi.mock('../components/Navigation', () => ({ default: () => null }))
vi.mock('../components/PendingFriendLink', () => ({ default: () => null }))
vi.mock('../components/PWAInstallPrompt', () => ({ default: () => null }))
vi.mock('../components/PerformanceDashboard', () => ({ default: () => null }))
vi.mock('../components/GoogleAnalytics', () => ({ default: () => null }))
vi.mock('../components/PageTracker', () => ({ default: () => null }))
vi.mock('../components/OfflineIndicator', () => ({ default: () => null }))

window.scrollTo = vi.fn()

it('/dashboard no longer exists: it redirects to the recipes page at /', async () => {
  window.history.pushState({}, '', '/dashboard')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'recipes home' })).toBeInTheDocument()
  await waitFor(() => expect(window.location.pathname).toBe('/'))
})
