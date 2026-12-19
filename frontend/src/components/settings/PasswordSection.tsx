import { useState } from 'react'
import { KeyIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../contexts/AuthContext'
import AlertBanner from '../AlertBanner'
import { buttonClass } from '../ui/Button'
import { inputClass, labelClass } from '../auth/formStyles'
import { passwordApi, MIN_PASSWORD_LENGTH } from '../../services/passwordApi'

function PasswordSection() {
  const { user, refreshUser } = useAuth()
  const hasPassword = user?.hasPassword !== false
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSaving) return
    setSuccess(null)
    if (next.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
      return
    }
    if (next !== confirm) {
      setError("The new passwords don't match")
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await passwordApi.changePassword(hasPassword ? current : undefined, next)
      setCurrent('')
      setNext('')
      setConfirm('')
      setSuccess(hasPassword
        ? 'Password updated. Other devices have been signed out.'
        : 'Password set. You can now also sign in with your email and password.')
      await refreshUser()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
      <div className="flex items-center gap-2.5 mb-2">
        <KeyIcon className="w-5 h-5 text-stone-400" aria-hidden="true" />
        <h2 className="text-heading text-stone-900 dark:text-stone-50">
          {hasPassword ? 'Change password' : 'Set a password'}
        </h2>
      </div>
      {!hasPassword && (
        <p className="text-sm text-stone-600 dark:text-stone-400 mb-4">
          You sign in with Google. Set a password to also sign in with your email.
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 mt-4 max-w-md">
        {/* Lets password managers associate the new password with the account */}
        <input type="email" name="username" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
        {hasPassword && (
          <div>
            <label htmlFor="current-password" className={labelClass}>Current password</label>
            <input
              id="current-password"
              type="password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className={inputClass}
              autoComplete="current-password"
            />
          </div>
        )}
        <div>
          <label htmlFor="settings-new-password" className={labelClass}>New password</label>
          <input
            id="settings-new-password"
            type="password"
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className={inputClass}
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
          />
        </div>
        <div>
          <label htmlFor="settings-confirm-password" className={labelClass}>Confirm new password</label>
          <input
            id="settings-confirm-password"
            type="password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={inputClass}
            autoComplete="new-password"
          />
        </div>

        {error && <AlertBanner variant="error" description={error} onDismiss={() => setError(null)} isCompact />}
        {success && <AlertBanner variant="success" description={success} onDismiss={() => setSuccess(null)} isCompact />}

        <button type="submit" disabled={isSaving} className={buttonClass({ variant: 'primary' })}>
          {isSaving ? 'Saving...' : hasPassword ? 'Update password' : 'Set password'}
        </button>
      </form>
    </div>
  )
}

export default PasswordSection
