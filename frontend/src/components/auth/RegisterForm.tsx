import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { RegisterData } from '../../types/user'
import AlertBanner from '../AlertBanner'
import { buttonClass } from '../ui/Button'
import { statusToneClass, useUsernameAvailability } from '../../hooks/useUsernameAvailability'
import { usersApi } from '../../services/usersApi'
import {
  INVALID_EMAIL_MESSAGE, MIN_PASSWORD_LENGTH, USERNAME_MAX_LENGTH, isValidEmail, normalizeEmail,
  normalizeUsername, passwordTooShortMessage, validateUsernameFormat
} from '../../utils/validation'
import { inputClass, labelClass } from './formStyles'
import PrivacyLink from './PrivacyLink'

interface RegisterFormProps {
  onSuccess?: () => void
  onSwitchToLogin?: () => void
}

function RegisterForm({ onSuccess, onSwitchToLogin }: RegisterFormProps) {
  const { register } = useAuth()
  const [formData, setFormData] = useState<RegisterData>({
    username: '',
    password: '',
    email: '',
    displayName: ''
  })
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const usernameTouched = useRef(false)

  // Prefill a suggested username; never overwrite what the user already typed.
  useEffect(() => {
    let stale = false
    usersApi.suggestUsername().then(
      ({ username }) => {
        if (!stale && !usernameTouched.current) setFormData(prev => ({ ...prev, username }))
      },
      () => { /* no suggestion: the field just stays empty */ }
    )
    return () => { stale = true }
  }, [])

  const liveName = normalizeUsername(formData.username)
  const { status: usernameStatus } = useUsernameAvailability(liveName)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return

    // Validation (mirrors the server)
    const username = normalizeUsername(formData.username)
    const email = normalizeEmail(formData.email ?? '')
    const displayName = (formData.displayName ?? '').replace(/\s+/g, ' ').trim()

    const usernameError = validateUsernameFormat(username)
    if (usernameError) {
      setError(usernameError)
      return
    }

    if (email && !isValidEmail(email)) {
      setError(INVALID_EMAIL_MESSAGE)
      return
    }

    if (!formData.password) {
      setError('Password is required')
      return
    }

    if (formData.password.length < MIN_PASSWORD_LENGTH) {
      setError(passwordTooShortMessage)
      return
    }

    if (formData.password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      await register({ ...formData, username, email, displayName })
      onSuccess?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setIsLoading(false)
    }
  }

  const handleChange = (field: keyof RegisterData) => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (field === 'username') usernameTouched.current = true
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
            <label htmlFor="username" className={labelClass}>
              Username
            </label>
            <input
              id="username"
              type="text"
              required
              value={formData.username}
              onChange={handleChange('username')}
              className={inputClass}
              placeholder="your_username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              maxLength={USERNAME_MAX_LENGTH}
              aria-describedby="username-hint"
            />
            <p id="username-hint" className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
              Public. Friends find you by it, and you sign in with it.
            </p>
            {liveName && (
              <p role="status" aria-live="polite" className={`mt-1 text-sm ${statusToneClass(usernameStatus.tone)}`}>
                {usernameStatus.text}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className={labelClass}>
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              value={formData.password}
              onChange={handleChange('password')}
              className={inputClass}
              placeholder="••••••••"
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className={labelClass}>
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
              placeholder="••••••••"
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          <fieldset className="space-y-4 rounded-lg border border-stone-200 p-4 dark:border-stone-800">
            <legend className="px-1 text-sm font-medium text-stone-700 dark:text-stone-300">Optional</legend>
            <div>
              <label htmlFor="email" className={labelClass}>
                Email
              </label>
              <input
                id="email"
                type="email"
                value={formData.email}
                onChange={handleChange('email')}
                className={inputClass}
                placeholder="your@email.com"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                aria-describedby="email-hint"
              />
              <p id="email-hint" className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
                Only used to reset your password. Without it, a forgotten password can't be recovered.
              </p>
            </div>

            <div>
              <label htmlFor="displayName" className={labelClass}>
                Name
              </label>
              <input
                id="displayName"
                type="text"
                value={formData.displayName}
                onChange={handleChange('displayName')}
                className={inputClass}
                placeholder="Your name"
                inputMode="text"
                autoComplete="name"
                autoCapitalize="words"
                autoCorrect="off"
                spellCheck="false"
                aria-describedby="displayName-hint"
              />
              <p id="displayName-hint" className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
                Shown next to your @username to friends.
              </p>
            </div>
          </fieldset>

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
          <PrivacyLink />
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