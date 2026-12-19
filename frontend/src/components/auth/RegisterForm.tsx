import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { RegisterData } from '../../types/user'
import AlertBanner from '../AlertBanner'
import { buttonClass } from '../ui/Button'

interface RegisterFormProps {
  onSuccess?: () => void
  onSwitchToLogin?: () => void
}

function RegisterForm({ onSuccess, onSwitchToLogin }: RegisterFormProps) {
  const { register } = useAuth()
  const [formData, setFormData] = useState<RegisterData>({
    email: '',
    password: '',
    displayName: ''
  })
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return

    // Validation
    if (!formData.email.trim()) {
      setError('Email is required')
      return
    }

    if (!formData.email.includes('@') || !formData.email.includes('.')) {
      setError('Please enter a valid email address')
      return
    }

    if (!formData.displayName.trim()) {
      setError('Display name is required')
      return
    }

    if (!formData.password) {
      setError('Password is required')
      return
    }

    if (formData.password.length < 6) {
      setError('Password must be at least 6 characters long')
      return
    }

    if (formData.password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      await register(formData)
      onSuccess?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setIsLoading(false)
    }
  }

  const handleChange = (field: keyof RegisterData) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({ ...prev, [field]: e.target.value }))
  }

  return (
    <div className="max-w-md mx-auto">
      <div className="bg-surface rounded-2xl border border-stone-200 dark:border-stone-800 p-6 sm:p-8">
        <div className="text-center mb-6">
          <h2 className="text-title text-stone-900 dark:text-stone-50">Create Account</h2>
          <p className="text-stone-600 dark:text-stone-400 mt-2">Join our recipe community</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="displayName" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
              Display Name
            </label>
            <input
              id="displayName"
              type="text"
              required
              value={formData.displayName}
              onChange={handleChange('displayName')}
              className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
              placeholder="Your name"
              inputMode="text"
              autoComplete="name"
              autoCapitalize="words"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={formData.email}
              onChange={handleChange('email')}
              className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
              placeholder="your@email.com"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              value={formData.password}
              onChange={handleChange('password')}
              className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
              placeholder="••••••••"
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
              placeholder="••••••••"
              autoComplete="new-password"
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
            {isLoading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        {onSwitchToLogin && (
          <div className="mt-6 text-center">
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Already have an account?{' '}
              <button
                onClick={onSwitchToLogin}
                className="rounded-sm font-medium text-accent-700 underline decoration-accent-300 underline-offset-4 hover:decoration-accent-600 dark:text-accent-300 dark:decoration-accent-700"
              >
                Sign in
              </button>
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default RegisterForm