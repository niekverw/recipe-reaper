import { useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import GoogleIcon from '../GoogleIcon'
import { FIELD, FIELD_H, LABEL } from '../ui/fieldStyles'
import { usersApi } from '../../services/usersApi'
import { INVALID_EMAIL_MESSAGE, isValidEmail, normalizeEmail } from '../../utils/validation'
import { FieldError, HINT, INVALID, RowForm, SettingRow, Visibility } from './SettingRow'
import { useFieldForm } from './useFieldForm'

const FIELD_ID = 'settings-email'
const PASSWORD_ID = 'settings-email-password'

function EmailForm({ close }: { close: () => void }) {
  const { user } = useAuth()
  const current = user?.email ?? ''
  const needsPassword = user?.hasPassword !== false
  const { value, setValue, error, setError, saving, inputRef, fail, commit } = useFieldForm(current, 'Could not save your email')
  const [password, setPassword] = useState('')
  const passwordRef = useRef<HTMLInputElement>(null)
  // Server errors about the password belong under the password field
  const passwordError = error !== null && needsPassword && /password/i.test(error)

  const save = async () => {
    const email = normalizeEmail(value)
    if (email && !isValidEmail(email)) return fail(INVALID_EMAIL_MESSAGE)
    if (email === current) return close()
    if (needsPassword && !password) return fail('Enter your current password', passwordRef)
    const done = await commit(
      () => usersApi.changeEmail(email || null, needsPassword ? password : undefined),
      email ? 'Email saved' : 'Email removed',
      (message) => (needsPassword && /password/i.test(message) ? passwordRef : inputRef)
    )
    if (done) close()
  }

  const errorId = `${FIELD_ID}-error`
  const passwordErrorId = `${PASSWORD_ID}-error`

  return (
    <RowForm onSubmit={save} onCancel={close} saving={saving}>
      <div>
        <input
          ref={inputRef}
          id={FIELD_ID}
          type="email"
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null) }}
          className={`${FIELD} ${FIELD_H} ${INVALID}`}
          placeholder="your@email.com"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error && !passwordError ? true : undefined}
          aria-describedby={error && !passwordError ? errorId : `${FIELD_ID}-hint ${FIELD_ID}-visibility`}
        />
        {error && !passwordError
          ? <FieldError id={errorId}>{error}</FieldError>
          : <p id={`${FIELD_ID}-hint`} className={HINT}>Only used to reset your password. Leave empty to remove it.</p>}
      </div>
      {needsPassword && (
        <div>
          <label htmlFor={PASSWORD_ID} className={LABEL}>Current password</label>
          <input
            ref={passwordRef}
            id={PASSWORD_ID}
            type="password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setError(null) }}
            className={`${FIELD} ${FIELD_H} ${INVALID}`}
            autoComplete="current-password"
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordError ? passwordErrorId : undefined}
          />
          {passwordError && <FieldError id={passwordErrorId}>{error}</FieldError>}
        </div>
      )}
    </RowForm>
  )
}

function EmailRow() {
  const { user } = useAuth()
  const googleLinked = !!user?.googleId
  return (
    <SettingRow
      label="Email"
      actionLabel={user?.email ? 'Edit email' : 'Add email'}
      actionText={user?.email ? 'Edit' : 'Add'}
      fieldId={FIELD_ID}
      visibility={<Visibility kind="private">Only you and the people in your household. Never shown to anyone else.</Visibility>}
      value={
        <>
          {user?.email || <span className="text-stone-500 dark:text-stone-400">Not set. Add one to be able to reset your password.</span>}
          {googleLinked && (
            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
              <GoogleIcon className="size-3" aria-hidden="true" />
              Signed in with Google. This email can't be changed.
            </span>
          )}
        </>
      }
      editor={googleLinked ? undefined : (close) => <EmailForm close={close} />}
    />
  )
}

export default EmailRow
