import { useAuth } from '../../contexts/AuthContext'
import { FIELD, FIELD_H } from '../ui/fieldStyles'
import { usersApi } from '../../services/usersApi'
import { MAX_DISPLAY_NAME_LENGTH } from '../../utils/validation'
import { FieldError, INVALID, RowForm, SettingRow, Visibility } from './SettingRow'
import { useFieldForm } from './useFieldForm'

const FIELD_ID = 'settings-name'

/** Trim and collapse whitespace, like the server does. */
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()

function NameForm({ close }: { close: () => void }) {
  const { user } = useAuth()
  const current = user?.displayName ?? ''
  const { value, setValue, error, setError, saving, inputRef, fail, commit } = useFieldForm(current, 'Could not save your name')

  const save = async () => {
    const name = normalize(value)
    if ([...name].length > MAX_DISPLAY_NAME_LENGTH) return fail(`Use at most ${MAX_DISPLAY_NAME_LENGTH} characters`)
    if (name === current) return close()
    if (await commit(() => usersApi.changeDisplayName(name), name ? 'Name saved' : 'Name removed')) close()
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
          aria-describedby={error ? `${FIELD_ID}-error` : `${FIELD_ID}-visibility`}
          placeholder="Optional"
        />
        {error && <FieldError id={`${FIELD_ID}-error`}>{error}</FieldError>}
      </div>
    </RowForm>
  )
}

function NameRow() {
  const { user } = useAuth()
  return (
    <SettingRow
      label="Name"
      value={user?.displayName || <span className="text-stone-500 dark:text-stone-400">Not set. Friends see your @username.</span>}
      actionLabel="Edit name"
      fieldId={FIELD_ID}
      visibility={<Visibility kind="shared">Your household and friends can see this.</Visibility>}
      editor={(close) => <NameForm close={close} />}
    />
  )
}

export default NameRow
