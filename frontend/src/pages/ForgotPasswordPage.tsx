import { useState } from 'react'
import { Link } from 'react-router-dom'
import AlertBanner from '../components/AlertBanner'
import { buttonClass } from '../components/ui/Button'
import { inputClass, labelClass, textLinkClass } from '../components/auth/formStyles'
import { passwordApi } from '../services/passwordApi'
import { INVALID_EMAIL_MESSAGE, isValidEmail, normalizeEmail } from '../utils/validation'

function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentMessage, setSentMessage] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    const address = normalizeEmail(email)
    if (!isValidEmail(address)) {
      setError(INVALID_EMAIL_MESSAGE)
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const data = await passwordApi.requestReset(address)
      setSentMessage(data.message || "If an account exists for that email, we've sent a link to reset your password.")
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
            <h1 className="text-title text-stone-900 dark:text-stone-50">Forgot your password?</h1>
            <p className="text-stone-600 dark:text-stone-400 mt-2">
              Enter your email and we'll send you a link to choose a new one.
            </p>
            <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
              Accounts without an email can't be recovered here.
            </p>
          </div>

          {sentMessage ? (
            <div className="space-y-4">
              <AlertBanner variant="success" description={sentMessage} />
              <p className="text-sm text-stone-600 dark:text-stone-400">
                The link is valid for 1 hour. Check your spam folder if it doesn't arrive.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="email" className={labelClass}>Email</label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  placeholder="your@email.com"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                />
              </div>

              {error && (
                <AlertBanner variant="error" description={error} onDismiss={() => setError(null)} isCompact />
              )}

              <button
                type="submit"
                disabled={isLoading}
                className={buttonClass({ variant: 'primary', size: 'lg', fullWidth: true })}
              >
                {isLoading ? 'Sending...' : 'Send reset link'}
              </button>
            </form>
          )}

          <div className="mt-6 text-center text-sm">
            <Link to="/login" className={textLinkClass}>Back to sign in</Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ForgotPasswordPage
