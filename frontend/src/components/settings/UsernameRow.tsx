import { useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { statusToneClass, useUsernameAvailability } from '../../hooks/useUsernameAvailability'
import { buttonClass } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { FIELD, FIELD_H } from '../ui/fieldStyles'
import { usersApi } from '../../services/usersApi'
import { normalizeUsername, USERNAME_MAX_LENGTH } from '../../utils/validation'
import { INVALID, RowForm, SettingRow, Visibility } from './SettingRow'

const FIELD_ID = 'settings-username'

function UsernameForm({ close }: { close: () => void }) {
  const { user, refreshUser } = useAuth()
  const { toast } = useToast()
  const current = user?.username ?? ''
  const [value, setValue] = useState(current)
  const [isSaving, setIsSaving] = useState(false)
  const [isRolling, setIsRolling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const name = normalizeUsername(value)
  const { status: checkStatus, available, recheck } = useUsernameAvailability(name, current)
  const canSave = !!name && name !== current && available
  const status = error ? { text: error, tone: 'bad' as const } : checkStatus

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
      recheck()
    }
  }

  const bad = status.tone === 'bad'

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
              maxLength={USERNAME_MAX_LENGTH}
              aria-invalid={bad ? true : undefined}
              aria-describedby={`${FIELD_ID}-status ${FIELD_ID}-visibility`}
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
          className={`mt-1.5 min-h-5 text-sm ${statusToneClass(status.tone)}`}
        >
          {status.text}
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
      visibility={<Visibility kind="shared">Everyone on the app can see this. People find and add you by it, and you can also use it to sign in.</Visibility>}
      editor={(close) => <UsernameForm close={close} />}
    />
  )
}

export default UsernameRow
