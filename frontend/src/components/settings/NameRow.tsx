import { useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../ui/Toast'
import { FIELD, FIELD_H } from '../ui/fieldStyles'
import { usersApi, MAX_DISPLAY_NAME_LENGTH } from '../../services/usersApi'
import { FieldError, HINT, INVALID, RowForm, SettingRow } from './SettingRow'

const FIELD_ID = 'settings-name'

/** Trim and collapse whitespace, like the server does. */
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()

function NameForm({ close }: { close: () => void }) {
  const { user, refreshUser } = useAuth()
  const { toast } = useToast()
  const current = user?.displayName ?? ''
  const [value, setValue] = useState(current)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const fail = (message: string) => {
    setError(message)
    inputRef.current?.focus()
  }

  const save = async () => {
    const name = normalize(value)
    if (!name) return fail('Enter your name')
    if ([...name].length > MAX_DISPLAY_NAME_LENGTH) return fail(`Use at most ${MAX_DISPLAY_NAME_LENGTH} characters`)
    if (name === current) return close()
    setSaving(true)
    setError(null)
    try {
      await usersApi.changeDisplayName(name)
      await refreshUser()
      toast({ variant: 'success', message: 'Name saved' })
      close()
    } catch (err) {
      setSaving(false)
      fail(err instanceof Error ? err.message : 'Could not save your name')
    }
  }

  return (
    <RowForm onSubmit={save} onCancel={close} saving={saving}>
      <div>
        <input
          ref={inputRef}
          id={FIELD_ID}
          type="text"
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null) }}
          className={`${FIELD} ${FIELD_H} ${INVALID}`}
          autoComplete="name"
          autoCapitalize="words"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${FIELD_ID}-error` : `${FIELD_ID}-hint`}
        />
        {error
          ? <FieldError id={`${FIELD_ID}-error`}>{error}</FieldError>
          : <p id={`${FIELD_ID}-hint`} className={HINT}>Your housemates and friends see this name.</p>}
      </div>
    </RowForm>
  )
}

function NameRow() {
  const { user } = useAuth()
  return (
    <SettingRow
      label="Name"
      value={user?.displayName}
      actionLabel="Edit name"
      fieldId={FIELD_ID}
      editor={(close) => <NameForm close={close} />}
    />
  )
}

export default NameRow
