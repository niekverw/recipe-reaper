import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { buttonClass } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { FIELD, FIELD_H } from '../ui/fieldStyles'
import { usersApi, type UsernameAvailability } from '../../services/usersApi'
import { INVALID, RowForm, SettingRow } from './SettingRow'

const CHECK_DELAY_MS = 400
const FIELD_ID = 'settings-username'

type Check = { name: string; result: UsernameAvailability } | { name: string; error: string }

function UsernameForm({ close }: { close: () => void }) {
  const { user, refreshUser } = useAuth()
  const { toast } = useToast()
  const current = user?.username ?? ''
  const [value, setValue] = useState(current)
  const [check, setCheck] = useState<Check | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isRolling, setIsRolling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [recheck, setRecheck] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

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
  const canSave = !!name && !isCurrent && result?.available === true

  let status: { text: string; tone: 'ok' | 'bad' | 'muted' } | null = null
  if (error) status = { text: error, tone: 'bad' }
  else if (!name) status = { text: 'Enter a username', tone: 'muted' }
  else if (isCurrent) status = { text: 'This is your current username', tone: 'muted' }
  else if (result) {
    status = result.available
      ? { text: 'Available', tone: 'ok' }
      : { text: result.reason || 'Not available', tone: 'bad' }
  } else if (checkError) status = { text: checkError, tone: 'bad' }
  else status = { text: 'Checking...', tone: 'muted' }

  const handleRoll = async () => {
    setIsRolling(true)
    setError(null)
    try {
      const { username } = await usersApi.suggestUsername()
      setValue(username)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setIsRolling(false)
    }
  }

  const save = async () => {
    if (!canSave) return
    setIsSaving(true)
    setError(null)
    try {
      await usersApi.changeUsername(name)
      await refreshUser()
      toast({ variant: 'success', message: 'Username saved' })
      close()
    } catch (err) {
      setIsSaving(false)
      setError(err instanceof Error ? err.message : 'Something went wrong')
      inputRef.current?.focus()
      // The name may have been taken in the meantime: force a fresh check
      setCheck(null)
      setRecheck(n => n + 1)
    }
  }

  const bad = status?.tone === 'bad'

  return (
    <RowForm onSubmit={save} onCancel={close} saving={isSaving} saveDisabled={!canSave}>
      <div>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <span className="absolute inset-y-0 left-3 flex items-center text-sm text-stone-400" aria-hidden="true">@</span>
            <input
              ref={inputRef}
              id={FIELD_ID}
              type="text"
              value={value}
              onChange={(e) => { setValue(e.target.value); setError(null) }}
              className={`${FIELD} ${FIELD_H} pl-7 ${INVALID}`}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={24}
              aria-invalid={bad ? true : undefined}
              aria-describedby={`${FIELD_ID}-status ${FIELD_ID}-hint`}
            />
          </div>
          <button
            type="button"
            onClick={handleRoll}
            disabled={isRolling}
            aria-label="Suggest a random username"
            title="Suggest a random username"
            className={buttonClass({ variant: 'secondary', iconOnly: true })}
          >
            <span aria-hidden="true">🎲</span>
          </button>
        </div>
        <p
          id={`${FIELD_ID}-status`}
          role="status"
          aria-live="polite"
          className={`mt-1.5 min-h-5 text-sm ${
            status?.tone === 'ok' ? 'text-green-700 dark:text-green-400'
              : bad ? 'text-red-700 dark:text-red-400'
              : 'text-stone-500 dark:text-stone-400'
          }`}
        >
          {status?.text}
        </p>
        <p id={`${FIELD_ID}-hint`} className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
          People find you and add you as a friend by this name.
        </p>
      </div>
    </RowForm>
  )
}

function UsernameRow({ startEditing = false }: { startEditing?: boolean }) {
  const { user } = useAuth()
  return (
    <SettingRow
      label="Username"
      value={`@${user?.username ?? ''}`}
      actionLabel="Edit username"
      fieldId={FIELD_ID}
      startEditing={startEditing}
      editor={(close) => <UsernameForm close={close} />}
    />
  )
}

export default UsernameRow
