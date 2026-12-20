import { useEffect, useRef, useState } from 'react'
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../contexts/AuthContext'
import { useFriends } from '../../hooks/useFriends'
import { apiService } from '../../services/api'
import type { Household, HouseholdMember } from '../../types/user'
import AlertBanner from '../AlertBanner'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/ConfirmDialog'
import { useToast } from '../ui/Toast'
import { FIELD, FIELD_H } from '../ui/fieldStyles'
import { FieldError, HINT, INVALID, RowForm, SettingRow, SettingsCard, SettingsGroup, Visibility } from './SettingRow'

/** Name, else @username, for members who left the optional name empty. */
function memberName(m: HouseholdMember): string {
  return m.displayName || `@${m.username}`
}

/** Single-field form for creating or joining a household. */
function HouseholdForm({ id, placeholder, mono, saveText, hint, onSave, close }: {
  id: string
  placeholder: string
  mono?: boolean
  saveText: string
  hint: string
  onSave: (value: string) => Promise<void>
  close: () => void
}) {
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const save = async () => {
    if (!value.trim()) {
      setError('This field is required')
      inputRef.current?.focus()
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(value.trim())
    } catch (err) {
      setSaving(false)
      setError(err instanceof Error ? err.message : 'Something went wrong')
      inputRef.current?.focus()
    }
  }

  return (
    <RowForm onSubmit={save} onCancel={close} saving={saving} saveText={saveText}>
      <div>
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null) }}
          placeholder={placeholder}
          className={`${FIELD} ${FIELD_H} ${mono ? 'font-mono' : ''} ${INVALID}`}
          autoComplete="off"
          autoCapitalize={mono ? 'none' : 'words'}
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
        />
        {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : <p id={`${id}-hint`} className={HINT}>{hint}</p>}
      </div>
    </RowForm>
  )
}

function NoHousehold() {
  const { createHousehold, joinHousehold } = useAuth()
  const { toast } = useToast()
  return (
    <SettingsCard>
      <p className="px-4 py-3 text-sm text-stone-600 sm:px-5 dark:text-stone-400">
        You're not in a household yet. A household shares its recipes and shopping list.
      </p>
      <SettingRow
        label="New household"
        value={<span className="text-stone-500 dark:text-stone-400">Start one for the people you live with</span>}
        actionText="Create"
        actionLabel="Create a household"
        fieldId="household-name"
        editor={(close) => (
          <HouseholdForm
            id="household-name"
            placeholder="e.g. The Smith Family"
            saveText="Create"
            hint="You can invite others with a code afterwards."
            close={close}
            onSave={async (name) => {
              await createHousehold({ name })
              toast({ variant: 'success', message: 'Household created' })
            }}
          />
        )}
      />
      <SettingRow
        label="Invite code"
        value={<span className="text-stone-500 dark:text-stone-400">Join a household you were invited to</span>}
        actionText="Join"
        actionLabel="Join a household"
        fieldId="household-invite"
        editor={(close) => (
          <HouseholdForm
            id="household-invite"
            placeholder="Enter invite code"
            mono
            saveText="Join"
            hint="Ask a member for the code. It's in their settings."
            close={close}
            onSave={async (inviteCode) => {
              await joinHousehold({ inviteCode })
              toast({ variant: 'success', message: 'You joined the household' })
            }}
          />
        )}
      />
    </SettingsCard>
  )
}

function HouseholdSection() {
  const confirm = useConfirm()
  const { toast } = useToast()
  const { user, household, leaveHousehold } = useAuth()
  const friendsQuery = useFriends(!!household)
  const loseFriends = (friendsQuery.data?.friends.length ?? 0) > 0 ? " You'll also lose this household's friends." : ''
  const [details, setDetails] = useState<Household | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!household) return
    let stale = false
    apiService.getCurrentHousehold().then(
      res => { if (!stale) setDetails(res.household) },
      err => {
        console.error('Failed to load household details:', err)
        if (!stale) setError('Failed to load household details')
      }
    )
    return () => { stale = true }
  }, [household])

  const handleLeave = async () => {
    const ok = await confirm({
      title: 'Leave this household?',
      description: `You will lose access to all household recipes.${loseFriends}`,
      confirmLabel: 'Leave household',
      tone: 'danger'
    })
    if (!ok) return
    try {
      setLeaving(true)
      setError(null)
      await leaveHousehold()
      toast({ variant: 'success', message: 'You left the household' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to leave household')
    } finally {
      setLeaving(false)
    }
  }

  const handleRegenerate = async () => {
    const ok = await confirm({
      title: 'Make a new invite code?',
      description: 'The old code will no longer work.',
      confirmLabel: 'New code',
      tone: 'danger'
    })
    if (!ok) return
    try {
      setRegenerating(true)
      setError(null)
      const res = await apiService.regenerateInviteCode()
      setDetails(res.household)
      toast({ variant: 'success', message: 'New invite code made' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate invite code')
    } finally {
      setRegenerating(false)
    }
  }

  const copyCode = async () => {
    if (!details?.inviteCode) return
    try {
      await navigator.clipboard.writeText(details.inviteCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy invite code:', err)
      toast({ variant: 'error', message: "Couldn't copy the code" })
    }
  }

  const members = details?.members ?? []

  return (
    <SettingsGroup id="settings-household" title="Household">
      {error && <AlertBanner variant="error" description={error} onDismiss={() => setError(null)} isCompact className="mb-3" />}
      {!household ? <NoHousehold /> : (
        <SettingsCard>
          <div>
            <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5 pb-1 sm:px-5">
              <p className="min-w-0 font-medium text-stone-900 [overflow-wrap:anywhere] dark:text-stone-50">{household.name}</p>
              {members.length > 0 && (
                <p className="shrink-0 text-sm text-stone-500 dark:text-stone-400">
                  {members.length} {members.length === 1 ? 'member' : 'members'}
                </p>
              )}
            </div>
            <div className="px-4 pb-1 sm:px-5">
              <Visibility kind="shared">Your friends, their friends, people you send a friend request to, and anyone with your friend link can see the household name.</Visibility>
            </div>
            {members.length > 0 && (
              <ul className="px-4 pt-1 pb-3 sm:px-5" aria-label="Members">
                {members.map(m => (
                  <li key={m.id} className="flex items-center gap-3 py-1.5">
                    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-100 text-sm font-medium text-accent-700 dark:bg-accent-900 dark:text-accent-300">
                      {memberName(m).replace(/^@/, '').charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-stone-900 dark:text-stone-50">
                        {memberName(m)}{m.id === user?.id && <span className="text-stone-500 dark:text-stone-400"> (you)</span>}
                      </span>
                      {m.email && <span className="block truncate text-xs text-stone-500 dark:text-stone-400">{m.email}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {details?.inviteCode && (
            <div className="px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <div className="min-w-0">
                  <p className="text-sm text-stone-500 dark:text-stone-400">Invite code</p>
                  <code className="font-mono text-[0.9375rem] tracking-wider text-stone-900 sm:text-sm dark:text-stone-50">{details.inviteCode}</code>
                </div>
                <div className="-mr-2 flex items-center gap-1">
                  <Button variant="secondary" size="sm" icon={copied ? CheckIcon : ClipboardDocumentIcon} onClick={copyCode}>
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={handleRegenerate} loading={regenerating} aria-label="Make a new invite code">
                    New code
                  </Button>
                </div>
              </div>
              <div className="mt-1.5">
                <Visibility kind="private">Anyone with this code can join your household. Only share it with people you live with.</Visibility>
              </div>
            </div>
          )}

          <div className="px-4 py-2 sm:px-5">
            <Button variant="danger-ghost" size="sm" onClick={handleLeave} loading={leaving} className="-ml-2.5">
              {leaving ? 'Leaving...' : 'Leave household'}
            </Button>
          </div>
        </SettingsCard>
      )}
    </SettingsGroup>
  )
}

export default HouseholdSection
