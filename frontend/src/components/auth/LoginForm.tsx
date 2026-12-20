import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { LoginData } from '../../types/user'
import { generatePKCEPair } from '../../utils/pkce'
import AlertBanner from '../AlertBanner'
import { buttonClass } from '../ui/Button'
import GoogleIcon from '../GoogleIcon'
import { inputClass, labelClass, textLinkClass } from './formStyles'

interface LoginFormProps {
  onSuccess?: () => void
  onSwitchToRegister?: () => void
}

function LoginForm({ onSuccess, onSwitchToRegister }: LoginFormProps) {
  const { login } = useAuth()
  const [formData, setFormData] = useState<LoginData>({
    identifier: '',
    password: ''
  })
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return

    setIsLoading(true)
    setError(null)

    try {
      await login(formData)
      onSuccess?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setIsLoading(false)
    }
  }

  const handleChange = (field: keyof LoginData) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({ ...prev, [field]: e.target.value }))
  }


  return (
    <div className="max-w-md mx-auto">
      <div className="bg-surface rounded-2xl border border-stone-200 dark:border-stone-800 p-6 sm:p-8">
        <div className="text-center mb-6">
          <h2 className="text-title text-stone-900 dark:text-stone-50">Welcome Back</h2>
          <p className="text-stone-600 dark:text-stone-400 mt-2">Sign in to your account</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="identifier" className={labelClass}>
              Username or email
            </label>
            <input
              id="identifier"
              type="text"
              required
              value={formData.identifier}
              onChange={handleChange('identifier')}
              className={inputClass}
              placeholder="username or your@email.com"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor="password" className={labelClass}>
                Password
              </label>
              <Link
                to="/forgot-password"
                className={`${textLinkClass} text-sm`}
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="password"
              type="password"
              required
              value={formData.password}
              onChange={handleChange('password')}
              className={inputClass}
              placeholder="••••••••"
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          {error && (
            <AlertBanner
              variant="error"
              description={error}
              onDismiss={() => setError(null)}
              isCompact
            />
          )}

          <button
            type="submit"
            disabled={isLoading}
            className={buttonClass({ variant: 'primary', size: 'lg', fullWidth: true })}
          >
            {isLoading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-4">
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-stone-300 dark:border-stone-700" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-2 bg-surface text-stone-500 dark:text-stone-400">
                Or continue with
              </span>
            </div>
          </div>

          <button
            onClick={async () => {
              try {
                // Generate PKCE pair for enhanced security
                const { codeVerifier, codeChallenge } = await generatePKCEPair()

                // Redirect to backend with PKCE challenge and verifier
                const baseUrl = import.meta.env.VITE_API_BASE_URL || '/api'
                const authUrl = `${baseUrl}/auth/google?code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&code_verifier=${encodeURIComponent(codeVerifier)}`
                window.location.href = authUrl
              } catch (error) {
                console.error('Failed to generate PKCE pair:', error)
                setError('Failed to initiate Google authentication. Please try again.')
              }
            }}
            type="button"
            className={buttonClass({ variant: 'secondary', size: 'lg', fullWidth: true, className: 'mt-4' })}
          >
            <GoogleIcon className="w-5 h-5" aria-hidden="true" />
            Continue with Google
          </button>
        </div>

        {onSwitchToRegister && (
          <div className="mt-6 text-center">
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Don't have an account?{' '}
              <button
                onClick={onSwitchToRegister}
                className={textLinkClass}
              >
                Sign up
              </button>
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default LoginForm