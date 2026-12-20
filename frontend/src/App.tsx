import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Suspense, lazy, useEffect } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './query/client'
import { ThemeProvider } from './contexts/ThemeContext'
import { AuthProvider } from './contexts/AuthContext'
import { OfflineProvider } from './contexts/OfflineContext'
import Navigation from './components/Navigation'
import OfflineIndicator from './components/OfflineIndicator'
import PWAInstallPrompt from './components/PWAInstallPrompt'
import GoogleAnalytics from './components/GoogleAnalytics'
import PageTracker from './components/PageTracker'
import PerformanceDashboard from './components/PerformanceDashboard'
import LoadingScreen from './components/LoadingScreen'
import ScrollToTop from './components/ScrollToTop'
import { ToastProvider } from './components/ui/Toast'
import { ConfirmProvider } from './components/ui/ConfirmDialog'
// Critical routes - loaded eagerly
import RecipesPage from './pages/RecipesPage'
import LoginPage from './pages/LoginPage'
import PendingFriendLink from './components/PendingFriendLink'
import { logger } from './utils/logger'

// Non-critical routes - lazy loaded for performance
const RecipeDetailPage = lazy(() => import('./pages/RecipeDetailPage'))
const RecipeFormPage = lazy(() => import('./pages/RecipeFormPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage'))
const ShareTargetPage = lazy(() => import('./pages/ShareTargetPage'))
const ShoppingListPage = lazy(() => import('./pages/ShoppingListPage'))
const SocialPage = lazy(() => import('./pages/SocialPage/SocialPage'))
const FriendPage = lazy(() => import('./pages/SocialPage/FriendPage'))
const FriendLinkPage = lazy(() => import('./pages/FriendLinkPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'))
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))

function App() {
  useEffect(() => {
    // Defer heavy utilities until after initial render using idle callback
    const scheduleUtilityLoading = () => {
      const idleCallback = (window as typeof window & { requestIdleCallback?: (callback: IdleRequestCallback) => number }).requestIdleCallback

      const loadUtilities = () => {
        // Check if performance monitoring is enabled (default: true)
        const enablePerformanceMonitoring = import.meta.env.VITE_ENABLE_PERFORMANCE_MONITORING !== 'false'

        if (enablePerformanceMonitoring) {
          // Load performance monitoring after idle
          import('./utils/performanceMonitor').then(({ performanceMonitor }) => {
            performanceMonitor.initialize()
            // Add debug commands to console
            ;(window as any).debugPerformance = () => performanceMonitor.debug()
            ;(window as any).clearPerformanceMetrics = () => performanceMonitor.clearStoredMetrics()
            logger.debug('✅ Performance monitoring enabled (loaded after idle). Use debugPerformance() in console.')
            logger.debug('💡 Tip: Use debugPerformance() in console to see metrics, clearPerformanceMetrics() to reset')
          }).catch((error) => {
            console.error('Failed to initialize performance monitoring:', error)
          })
        }
      }

      if (typeof idleCallback === 'function') {
        idleCallback(loadUtilities)
      } else {
        // Fallback for browsers without requestIdleCallback
        setTimeout(loadUtilities, 2000)
      }
    }

    // Schedule utility loading after component mount
    scheduleUtilityLoading()
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <OfflineProvider>
        <Router>
          <ToastProvider>
          <ConfirmProvider>
          <AuthProvider>
            <GoogleAnalytics />
            <ScrollToTop />
            <PageTracker />
            <PendingFriendLink />
            <div className="min-h-dvh bg-canvas text-stone-900 dark:text-stone-100">
              <OfflineIndicator />
              <Navigation />
              {/* Offset content for fixed mobile header */}
              <main className="pt-16 sm:pt-0">
                <Suspense fallback={<LoadingScreen message="Loading page..." />}>
                  <Routes>
                    <Route path="/" element={<RecipesPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/dashboard" element={<Navigate to="/" replace />} />
                    <Route path="/auth/callback" element={<AuthCallbackPage />} />
                    <Route path="/share-target" element={<ShareTargetPage />} />
                    <Route path="/recipe/:id" element={<RecipeDetailPage />} />
                    <Route path="/add-recipe" element={<RecipeFormPage />} />
                    <Route path="/recipe/:id/edit" element={<RecipeFormPage />} />
                    <Route path="/shopping-list" element={<ShoppingListPage />} />
                    <Route path="/social" element={<SocialPage />} />
                    <Route path="/social/friends/:householdId" element={<FriendPage />} />
                    <Route path="/f/:code" element={<FriendLinkPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/privacy" element={<PrivacyPage />} />
                  </Routes>
                </Suspense>
              </main>
              <PWAInstallPrompt />
            </div>
            {import.meta.env.DEV && <PerformanceDashboard />}
          </AuthProvider>
          </ConfirmProvider>
          </ToastProvider>
        </Router>
      </OfflineProvider>
    </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App