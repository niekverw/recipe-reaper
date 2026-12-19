import { useEffect, useState } from 'react'
import { AtSymbolIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../contexts/AuthContext'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import AlertBanner from '../AlertBanner'
import { Button, buttonClass } from '../ui/Button'
import { inputClass, labelClass } from '../auth/formStyles'
import { usersApi, type UsernameAvailability } from '../../services/usersApi'

const CHECK_DELAY_MS = 400

type Check = { name: string; result: UsernameAvailability } | { name: string; error: string }

function UsernameSection() {
  const { user, refreshUser } = useAuth()
  const current = user?.username ?? ''
  const [value, setValue] = useState(current)
  const [check, setCheck] = useState<Check | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isRolling, setIsRolling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [recheck, setRecheck] = useState(0)

  const name = value.trim().toLowerCase()
  const debounced = useDebouncedValue(name, CHECK_DELAY_MS)

  // Live availability check. The cleanup flag drops responses for names that are no longer current.
  useEffect(() => {
    if (!debounced || debounced === current) return
    let stale = false
    usersApi.checkUsername(debounced).then(
      result => { if (!stale) setCheck({ name: debounced, result }) },
      err => { if (!stale) setCheck({ name: debounced, error: err instanceof Error ? err.message : 'Could not check that username' }) }
    )
    return () => { stale = true }
  }, [debounced, current, recheck])

  const isCurrent = name === current
  const settled = check !== null && check.name === name
  const result = settled && 'result' in check ? check.result : null
  const checkError = settled && 'error' in check ? check.error : null
  const canSave = !!name && !isCurrent && !isSaving && result?.available === true

  let status: { text: string; tone: 'ok' | 'bad' | 'muted' } | null = null
  if (name && isCurrent) status = { text: 'This is your current username', tone: 'muted' }
  else if (name && result) {
    status = result.available
      ? { text: 'Available', tone: 'ok' }
      : { text: result.reason || 'Not available', tone: 'bad' }
  } else if (name && checkError) status = { text: checkError, tone: 'bad' }
  else if (name) status = { text: 'Checking...', tone: 'muted' }

  const handleRoll = async () => {
    setIsRolling(true)
    setError(null)
    setSuccess(null)
    try {
      const { username } = await usersApi.suggestUsername()
      setValue(username)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setIsRolling(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    setIsSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const saved = await usersApi.changeUsername(name)
      setValue(saved.username)
      setSuccess('Username updated')
      await refreshUser()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      // The name may have been taken in the meantime: force a fresh check
      setCheck(null)
      setRecheck(n => n + 1)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
      <div className="flex items-center gap-2.5 mb-2">
        <AtSymbolIcon className="w-5 h-5 text-stone-400" aria-hidden="true" />
        <h2 className="text-heading text-stone-900 dark:text-stone-50">Username</h2>
      </div>
      <p className="text-sm text-stone-600 dark:text-stone-400">
        Other people see you as @{current}. You can change it anytime.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4 mt-4 max-w-md">
        <div>
          <label htmlFor="settings-username" className={labelClass}>Username</label>
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <span className="absolute inset-y-0 left-3 flex items-center text-stone-400" aria-hidden="true">@</span>
              <input
                id="settings-username"
                type="text"
                value={value}
                onChange={(e) => { setValue(e.target.value); setSuccess(null); setError(null) }}
                className={`${inputClass} pl-7`}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={24}
                aria-describedby="settings-username-status"
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={handleRoll}
              disabled={isRolling}
              aria-label="Suggest a random username"
              title="Suggest a random username"
            >
              <span aria-hidden="true">🎲</span>
            </Button>
          </div>
          <p
            id="settings-username-status"
            role="status"
            aria-live="polite"
            className={`mt-1.5 text-sm min-h-5 ${
              status?.tone === 'ok' ? 'text-green-700 dark:text-green-400'
                : status?.tone === 'bad' ? 'text-red-700 dark:text-red-400'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            {status?.text}
          </p>
        </div>

        {error && <AlertBanner variant="error" description={error} onDismiss={() => setError(null)} isCompact />}
        {success && <AlertBanner variant="success" description={success} onDismiss={() => setSuccess(null)} isCompact />}

        <button type="submit" disabled={!canSave} className={buttonClass({ variant: 'primary' })}>
          {isSaving ? 'Saving...' : 'Save username'}
        </button>
      </form>
    </div>
  )
}

export default UsernameSection
