import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import LoginForm from '../components/auth/LoginForm'
import RegisterForm from '../components/auth/RegisterForm'
import AlertBanner from '../components/AlertBanner'

function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, isLoading } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(
    searchParams.get('reset') === 'success' ? 'Your password has been reset. Sign in with your new password.' : null
  )
  const [mode, setMode] = useState<'login' | 'register'>('login')

  useEffect(() => {
    // Handle OAuth errors from URL parameters
    const errorParam = searchParams.get('error')
    if (errorParam) {
      switch (errorParam) {
        case 'auth_failed':
          setError('Google authentication failed. Please try again.')
          break
        case 'login_failed':
          setError('Login failed after authentication. Please try again.')
          break
        default:
          setError('Authentication error occurred. Please try again.')
      }
    }
  }, [searchParams])

  useEffect(() => {
    // Redirect home if already logged in
    if (user && !isLoading) {
      navigate('/', { replace: true })
    }
  }, [user, isLoading, navigate])

  const handleSuccess = () => {
    navigate('/', { replace: true })
  }

  if (isLoading) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent-600 mx-auto"></div>
          <p className="mt-2 text-stone-600 dark:text-stone-400">Loading...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 sm:px-6 lg:px-8">
    <div className="max-w-md w-full space-y-4">
        <div className="text-center">
          <h1 className="text-display text-stone-900 dark:text-stone-50">Recipe Reaper</h1>
          <p className="mt-2 text-stone-600 dark:text-stone-400">Your personal recipe collection</p>
        </div>

        {error && (
          <AlertBanner
            variant="error"
            description={error}
            onDismiss={() => setError(null)}
          />
        )}

        {notice && (
          <AlertBanner
            variant="success"
            description={notice}
            onDismiss={() => setNotice(null)}
          />
        )}

        {mode === 'login' ? (
          <LoginForm
            onSuccess={handleSuccess}
            onSwitchToRegister={() => setMode('register')}
          />
        ) : (
          <RegisterForm
            onSuccess={handleSuccess}
            onSwitchToLogin={() => setMode('login')}
          />
        )}
      </div>
    </div>
  )
}

export default LoginPage