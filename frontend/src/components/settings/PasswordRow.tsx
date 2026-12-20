import { useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../ui/Toast'
import { FIELD, FIELD_H, LABEL } from '../ui/fieldStyles'
import { passwordApi } from '../../services/passwordApi'
import { passwordTooShortMessage, MIN_PASSWORD_LENGTH } from '../../utils/validation'
import { FieldError, HINT, INVALID, RowForm, SettingRow } from './SettingRow'

const ERROR_ID = 'settings-password-error'

function PasswordForm({ close }: { close: () => void }) {
  const { user, refreshUser } = useAuth()
  const { toast } = useToast()
  const hasPassword = user?.hasPassword !== false
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ text: string; field: 'current' | 'next' | 'confirm' } | null>(null)
  const refs = {
    current: useRef<HTMLInputElement>(null),
    next: useRef<HTMLInputElement>(null),
    confirm: useRef<HTMLInputElement>(null)
  }

  const fail = (text: string, field: 'current' | 'next' | 'confirm') => {
    setError({ text, field })
    refs[field].current?.focus()
  }

  const save = async () => {
    if (hasPassword && !current) return fail('Enter your current password', 'current')
    if (next.length < MIN_PASSWORD_LENGTH) return fail(passwordTooShortMessage, 'next')
    if (next !== confirm) return fail("The new passwords don't match", 'confirm')
    setSaving(true)
    setError(null)
    try {
      await passwordApi.changePassword(hasPassword ? current : undefined, next)
      await refreshUser()
      toast({
        variant: 'success',
        message: hasPassword
          ? 'Password updated. Other devices have been signed out.'
          : 'Password set. You can now also sign in with your password.'
      })
      close()
    } catch (err) {
      setSaving(false)
      const text = err instanceof Error ? err.message : 'Something went wrong'
      fail(text, hasPassword && /current/i.test(text) ? 'current' : 'next')
    }
  }

  const field = (key: 'current' | 'next' | 'confirm', id: string, label: string, value: string, set: (v: string) => void, autoComplete: string) => (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input
        ref={refs[key]}
        id={id}
        type="password"
        value={value}
        onChange={(e) => { set(e.target.value); setError(null) }}
        className={`${FIELD} ${FIELD_H} ${INVALID}`}
        autoComplete={autoComplete}
        aria-invalid={error?.field === key ? true : undefined}
        aria-describedby={error?.field === key ? ERROR_ID : undefined}
      />
      {error?.field === key && <FieldError id={ERROR_ID}>{error.text}</FieldError>}
    </div>
  )

  return (
    <RowForm onSubmit={save} onCancel={close} saving={saving} saveText={hasPassword ? 'Update password' : 'Set password'}>
      {/* Lets password managers associate the new password with the account */}
      <input type="text" name="username" autoComplete="username" value={user?.email ?? user?.username ?? ''} readOnly hidden />
      {!hasPassword && (
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Set a password to also sign in without Google.
        </p>
      )}
      {hasPassword && field('current', 'current-password', 'Current password', current, setCurrent, 'current-password')}
      {field('next', 'settings-new-password', 'New password', next, setNext, 'new-password')}
      {field('confirm', 'settings-confirm-password', 'Confirm new password', confirm, setConfirm, 'new-password')}
      {hasPassword && <p className={HINT}>Other devices will be signed out.</p>}
    </RowForm>
  )
}

function PasswordRow() {
  const { user } = useAuth()
  const hasPassword = user?.hasPassword !== false
  return (
    <SettingRow
      label="Password"
      value={hasPassword
        ? <><span aria-hidden="true" className="tracking-widest text-stone-500 dark:text-stone-400">••••••••</span><span className="sr-only">Set</span></>
        : <span className="text-stone-500 dark:text-stone-400">Not set. You sign in with Google.</span>}
      actionText={hasPassword ? 'Change' : 'Set'}
      actionLabel={hasPassword ? 'Change password' : 'Set a password'}
      editor={(close) => <PasswordForm close={close} />}
    />
  )
}

export default PasswordRow
