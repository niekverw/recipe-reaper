import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AlertBanner from '../components/AlertBanner'
import { buttonClass } from '../components/ui/Button'
import { inputClass, labelClass, textLinkClass } from '../components/auth/formStyles'
import { passwordApi } from '../services/passwordApi'
import { MIN_PASSWORD_LENGTH, passwordTooShortMessage } from '../utils/validation'

function ResetPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(passwordTooShortMessage)
      return
    }
    if (password !== confirm) {
      setError("The passwords don't match")
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      await passwordApi.resetPassword(token, password)
      navigate('/login?reset=success', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] flex items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full">
        <div className="bg-surface rounded-2xl border border-stone-200 dark:border-stone-800 p-6 sm:p-8">
          <div className="text-center mb-6">
            <h1 className="text-title text-stone-900 dark:text-stone-50">Choose a new password</h1>
          </div>

          {!token ? (
            <div className="space-y-4">
              <AlertBanner
                variant="error"
                description="This reset link is incomplete. Open the link from your email again, or request a new one."
              />
              <div className="text-center text-sm">
                <Link to="/forgot-password" className={textLinkClass}>Request a new link</Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="new-password" className={labelClass}>New password</label>
                <input
                  id="new-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                />
              </div>
              <div>
                <label htmlFor="confirm-password" className={labelClass}>Confirm new password</label>
                <input
                  id="confirm-password"
                  type="password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                />
              </div>

              {error && (
                <AlertBanner
                  variant="error"
                  description={error}
                  onDismiss={() => setError(null)}
                  isCompact
                  actions={error.includes('expired') ? (
                    <Link to="/forgot-password" className={textLinkClass}>Request a new link</Link>
                  ) : undefined}
                />
              )}

              <button
                type="submit"
                disabled={isLoading}
                className={buttonClass({ variant: 'primary', size: 'lg', fullWidth: true })}
              >
                {isLoading ? 'Saving...' : 'Set new password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

export default ResetPasswordPage
