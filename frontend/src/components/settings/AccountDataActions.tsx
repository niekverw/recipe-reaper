import { useState } from 'react'
import { isApiError } from '../../offline/errors'
import { startGoogleSignIn } from '../../utils/googleAuth'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { usersApi } from '../../services/usersApi'
import { Button } from '../ui/Button'
import GoogleIcon from '../GoogleIcon'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { useToast } from '../ui/Toast'
import { FIELD, FIELD_H, LABEL } from '../ui/fieldStyles'
import { normalizeUsername } from '../../utils/validation'
import AlertBanner from '../AlertBanner'
import { FieldError, INVALID } from './SettingRow'

const quietButton = 'rounded-sm underline underline-offset-4 decoration-stone-300 hover:text-stone-700 hover:decoration-stone-500 disabled:opacity-60 dark:decoration-stone-600 dark:hover:text-stone-200'

const DELETE_ITEMS = [
  'All your recipes, their photos and your original import text',
  'Your comments (and their photos) and your shopping list items',
  'Your household membership (the household is removed if you are the last member)'
]
const HOUSEHOLD_LOSS = 'Your household loses access to your recipes and the items you added to the shared shopping list'

function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, household, deleteAccount } = useAuth()
  const hasOtherMembers = (household?.members?.length ?? 0) > 1
  const { toast } = useToast()
  const navigate = useNavigate()
  const hasPassword = user?.hasPassword !== false
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsReauth, setNeedsReauth] = useState(false)

  const close = () => {
    if (busy) return
    setUsername(''); setPassword(''); setError(null); setNeedsReauth(false)
    onClose()
  }

  const usernameMatches = !!user && normalizeUsername(username) === user.username
  const ready = usernameMatches && (!hasPassword || password.length > 0)

  const confirm = async () => {
    if (!ready || !user) return
    setBusy(true)
    setError(null)
    try {
      await deleteAccount(normalizeUsername(username), hasPassword ? password : undefined)
      toast({ variant: 'success', message: 'Your account and data are deleted. Goodbye, and thanks for the feast.', duration: 10000 })
      navigate('/', { replace: true })
    } catch (err) {
      setNeedsReauth(isApiError(err) && err.code === 'REAUTH_REQUIRED')
      setError(err instanceof Error ? err.message : 'Could not delete your account')
      setBusy(false)
    }
  }

  // Google sign-in returns to the home page; after that the user can delete from Settings again
  const reauth = async () => {
    try {
      await startGoogleSignIn()
    } catch {
      setError('Failed to initiate Google authentication. Please try again.')
      setNeedsReauth(false)
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, type: string, autoComplete: string) => (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => { set(e.target.value); setError(null) }}
        className={`${FIELD} ${FIELD_H} ${INVALID}`}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
    </div>
  )

  return (
    <ConfirmDialog
      open={open}
      tone="danger"
      title="Delete your account?"
      description={
        <>
          <p>This permanently deletes:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {DELETE_ITEMS.map((item) => <li key={item}>{item}</li>)}
            {hasOtherMembers && <li>{HOUSEHOLD_LOSS}</li>}
          </ul>
          <p className="mt-2">Recipes friends saved from you stay with them. This cannot be undone. Copies in our backups are removed after about 90 days.</p>
        </>
      }
      confirmLabel="Delete forever"
      confirmDisabled={!ready}
      confirmLoading={busy}
      onConfirm={confirm}
      onCancel={close}
    >
      <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void confirm() }} noValidate>
        {field('delete-confirm-username', `Type your username (${user?.username}) to confirm`, username, setUsername, 'text', 'off')}
        {hasPassword && field('delete-current-password', 'Current password', password, setPassword, 'password', 'current-password')}
        {error && <FieldError id="delete-account-error">{error}</FieldError>}
        {needsReauth && (
          <Button type="button" variant="secondary" onClick={() => void reauth()}>
            <GoogleIcon className="h-5 w-5" aria-hidden="true" />
            Sign in with Google again
          </Button>
        )}
      </form>
    </ConfirmDialog>
  )
}

/** Quiet "Download my data" and "Delete account" actions for the bottom of Settings. */
function AccountDataActions() {
  const { toast } = useToast()
  const [downloading, setDownloading] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    setDownloading(true)
    setError(null)
    try {
      await usersApi.exportData()
      toast({ variant: 'success', message: 'Your data download has started.' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download your data')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <>
      {error && <AlertBanner variant="error" description={error} onDismiss={() => setError(null)} isCompact />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-500 dark:text-stone-400">
        <button type="button" onClick={download} disabled={downloading} className={quietButton}>
          {downloading ? 'Preparing your data...' : 'Download my data'}
        </button>
        <button type="button" onClick={() => setDeleteOpen(true)} className={`${quietButton} hover:text-red-700 dark:hover:text-red-400`}>
          Delete account
        </button>
      </div>
      <DeleteAccountDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </>
  )
}

export default AccountDataActions
