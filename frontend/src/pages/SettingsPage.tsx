import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useFriends } from '../hooks/useFriends'
import PasswordSection from '../components/settings/PasswordSection'
import UsernameSection from '../components/settings/UsernameSection'
import { apiService } from '../services/api'
import { Household } from '../types/user'
import { generatePKCEPair } from '../utils/pkce'
import { SUPPORTED_LANGUAGES, getLanguageName } from '../constants/languages'
import AlertBanner from '../components/AlertBanner'
import { useConfirm } from '../components/ui/ConfirmDialog'
import {
  UserIcon,
  UserGroupIcon,
  ClipboardDocumentIcon,
  ArrowPathIcon,
  UserPlusIcon,
  HomeIcon,
  ExclamationTriangleIcon,
  CheckIcon,
  EnvelopeIcon,
  ArrowRightOnRectangleIcon,
  LanguageIcon
} from '@heroicons/react/24/outline'
import { getRandomSettingsHumor } from '../utils/humor'
import { buttonClass, Spinner } from '../components/ui/Button'
import { FIELD, FIELD_H } from '../components/ui/fieldStyles'

function SettingsPage() {
  const confirm = useConfirm()
  const { user, household, createHousehold, joinHousehold, leaveHousehold, logout, refreshUser } = useAuth()
  const friendsQuery = useFriends(!!household)
  const loseFriends = (friendsQuery.data?.friends.length ?? 0) > 0 ? " You'll also lose this household's friends." : ''
  const [householdData, setHouseholdData] = useState<Household | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Create household form
  const [createForm, setCreateForm] = useState({ name: '' })
  const [showCreateForm, setShowCreateForm] = useState(false)

  // Join household form
  const [joinForm, setJoinForm] = useState({ inviteCode: '' })
  const [showJoinForm, setShowJoinForm] = useState(false)

  // Regenerate invite code
  const [regeneratingCode, setRegeneratingCode] = useState(false)

  // Copy invite code feedback
  const [codeCopied, setCodeCopied] = useState(false)

  // Translation preference
  const [translationLanguage, setTranslationLanguage] = useState<string>(user?.defaultTranslationLanguage || '')
  const [isSavingLanguage, setIsSavingLanguage] = useState(false)

  useEffect(() => {
    if (household) {
      loadHouseholdDetails()
    }
  }, [household])

  useEffect(() => {
    setTranslationLanguage(user?.defaultTranslationLanguage || '')
  }, [user?.defaultTranslationLanguage])

  const loadHouseholdDetails = async () => {
    if (!household) return

    try {
      setLoading(true)
      const response = await apiService.getCurrentHousehold()
      setHouseholdData(response.household)
    } catch (err) {
      console.error('Failed to load household details:', err)
      setError('Failed to load household details')
    } finally {
      setLoading(false)
    }
  }

  const handleCreateHousehold = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!createForm.name.trim()) return

    try {
      setLoading(true)
      setError(null)
      await createHousehold({ name: createForm.name.trim() })
      setCreateForm({ name: '' })
      setShowCreateForm(false)
      setSuccess('Household created successfully!')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create household')
    } finally {
      setLoading(false)
    }
  }

  const handleJoinHousehold = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!joinForm.inviteCode.trim()) return

    try {
      setLoading(true)
      setError(null)
      await joinHousehold({ inviteCode: joinForm.inviteCode.trim() })
      setJoinForm({ inviteCode: '' })
      setShowJoinForm(false)
      setSuccess('Successfully joined household!')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join household')
    } finally {
      setLoading(false)
    }
  }

  const handleLeaveHousehold = async () => {
    const ok = await confirm({
      title: 'Leave this household?',
      description: `You will lose access to all household recipes.${loseFriends}`,
      confirmLabel: 'Leave household',
      tone: 'danger'
    })
    if (!ok) return

    try {
      setLoading(true)
      setError(null)
      await leaveHousehold()
      setSuccess('Successfully left household')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to leave household')
    } finally {
      setLoading(false)
    }
  }

  const handleRegenerateInviteCode = async () => {
    const ok = await confirm({
      title: 'Regenerate invite code?',
      description: 'The old code will no longer work.',
      confirmLabel: 'Regenerate',
      tone: 'danger'
    })
    if (!ok) return

    try {
      setRegeneratingCode(true)
      setError(null)
      const response = await apiService.regenerateInviteCode()
      setHouseholdData(response.household)
      setSuccess('Invite code regenerated successfully!')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate invite code')
    } finally {
      setRegeneratingCode(false)
    }
  }

  const copyInviteCode = async () => {
    if (!householdData?.inviteCode) return

    try {
      await navigator.clipboard.writeText(householdData.inviteCode)
      setCodeCopied(true)
      setTimeout(() => setCodeCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy invite code:', err)
    }
  }

  const handleLogout = async () => {
    try {
      await logout()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sign out')
    }
  }

  const handleSaveTranslationPreference = async () => {
    try {
      setIsSavingLanguage(true)
      setError(null)

        await apiService.updateTranslationPreference(translationLanguage || null)

        await refreshUser()

      setSuccess('Translation preference updated successfully!')
      setTimeout(() => setSuccess(null), 3000)

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update translation preference')
    } finally {
      setIsSavingLanguage(false)
    }
  }

  const handleChangeGoogleAccount = async () => {
    try {
      // Generate PKCE pair for enhanced security
      const { codeVerifier, codeChallenge } = await generatePKCEPair()

      // Build URL with PKCE challenge/verifier and prompt parameter
      const baseUrl = import.meta.env.VITE_API_BASE_URL || `${window.location.origin}/api`
      const url = `${baseUrl}/auth/google?prompt=select_account&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&code_verifier=${encodeURIComponent(codeVerifier)}`

      // For PWA compatibility, ensure proper navigation
      try {
        // Clear any cached Google session data that might interfere with PWA keyboard
        if ('serviceWorker' in navigator) {
          // Force a clean navigation for PWA environments
          window.location.href = url
        } else {
          // Regular browser navigation
          window.location.assign(url)
        }
      } catch (error) {
        console.error('Navigation error:', error)
        // Fallback to simple assignment
        window.location.href = url
      }
    } catch (error) {
      console.error('Failed to generate PKCE pair:', error)
      setError('Failed to initiate Google account change. Please try again.')
    }
  }

  if (!user) {
    return (
      <div className="px-4 py-8 max-w-3xl mx-auto">
        <div className="text-center py-20">
          <p className="text-stone-600 dark:text-stone-400">Please log in to access settings.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 pt-5 sm:pt-8 pb-8 max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="mb-8 border-b border-stone-200 pb-5 dark:border-stone-800">
        <h1 className="text-title text-stone-900 dark:text-stone-50">
          Settings & Profile
        </h1>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {getRandomSettingsHumor()}
        </p>
      </div>

      {/* Success Message */}
      {success && (
        <AlertBanner
          variant="success"
          description={success}
          onDismiss={() => setSuccess(null)}
        />
      )}

      {/* Error Message */}
      {error && (
        <AlertBanner
          variant="error"
          description={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* Profile Section */}
      <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <UserIcon className="w-5 h-5 text-stone-400" aria-hidden="true" />
          <h2 className="text-heading text-stone-900 dark:text-stone-50">
            Profile Information
          </h2>
        </div>

        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-accent-100 dark:bg-accent-900 rounded-full flex items-center justify-center">
              <span className="text-2xl font-bold text-accent-600 dark:text-accent-400">
                {user.displayName.charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-medium text-stone-900 dark:text-stone-50">
                {user.displayName}
              </h3>
              <div className="flex items-center gap-2 text-stone-600 dark:text-stone-400">
                <EnvelopeIcon className="w-4 h-4" />
                <span className="text-sm">{user.email}</span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-500 mt-1">
                Member since {new Date(user.createdAt).toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>
      </div>

      <UsernameSection />

      <PasswordSection />

      {/* Language Preferences Section */}
      <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <LanguageIcon className="w-5 h-5 text-stone-400" aria-hidden="true" />
          <h2 className="text-heading text-stone-900 dark:text-stone-50">
            Language Preferences
          </h2>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="translationLanguage" className="block text-sm font-medium text-stone-900 dark:text-stone-50 mb-2">
              Default Translation Language
            </label>
              <select
                id="translationLanguage"
                value={translationLanguage}
                onChange={(e) => setTranslationLanguage(e.target.value)}
                className={`${FIELD} ${FIELD_H}`}
              >
              <option value="">No Translation (Keep Original Language)</option>
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
            <p className="text-sm text-stone-600 dark:text-stone-400 mt-2">
              Set your preferred language for imported recipes. When you import recipes from URLs, text, or images, they will be automatically translated to this language. You can override this setting for individual imports.
            </p>
            {translationLanguage && (
              <p className="text-sm text-accent-600 dark:text-accent-400 mt-1">
                <strong>Current setting:</strong> Recipes will be translated to {getLanguageName(translationLanguage)}
              </p>
            )}
          </div>

          <button
            onClick={handleSaveTranslationPreference}
            disabled={isSavingLanguage}
            className={buttonClass({ variant: 'primary' })}
          >
            {isSavingLanguage ? (
              <>
                <Spinner className="size-4" />
                Saving...
              </>
            ) : (
              <>
                <CheckIcon className="w-4 h-4" />
                Save Preference
              </>
            )}
          </button>
        </div>
      </div>

      {/* Household Management Section */}
      <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <UserGroupIcon className="w-5 h-5 text-stone-400" aria-hidden="true" />
          <h2 className="text-heading text-stone-900 dark:text-stone-50">
            Household Management
          </h2>
        </div>

        {household ? (
          /* Existing Household */
          <div className="space-y-6">
            {/* Current Household Info */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-medium text-stone-900 dark:text-stone-50">
                  {household.name}
                </h3>
                <div className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-400">
                  <UserGroupIcon className="w-4 h-4" />
                  {householdData?.members?.length || 0} members
                </div>
              </div>

              <p className="text-sm text-stone-600 dark:text-stone-400 mb-4">
                Created {new Date(household.createdAt).toLocaleDateString()}
              </p>

              {/* Members List */}
              {householdData?.members && householdData.members.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium text-stone-900 dark:text-stone-50 mb-3">
                    Members:
                  </h4>
                  <div className="grid gap-3">
                    {householdData.members.map((member) => (
                      <div
                        key={member.id}
                        className="flex items-center gap-3 p-3 bg-stone-900/[0.03] dark:bg-white/[0.04] rounded-lg"
                      >
                        <div className="w-8 h-8 bg-accent-100 dark:bg-accent-900 rounded-full flex items-center justify-center">
                          <span className="text-sm font-medium text-accent-600 dark:text-accent-400">
                            {member.displayName.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-stone-900 dark:text-stone-50">
                            {member.displayName}
                          </p>
                          <p className="text-xs text-stone-600 dark:text-stone-400">
                            {member.email}
                          </p>
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          Joined {new Date(member.joinedAt).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Invite Code Section */}
            {householdData?.inviteCode && (
              <div className="rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                <div className="flex items-center gap-2 mb-3">
                  <UserPlusIcon className="w-5 h-5 text-accent-600 dark:text-accent-400" />
                  <h4 className="font-medium text-stone-900 dark:text-stone-50">
                    Invite New Members
                  </h4>
                </div>

                <p className="text-sm text-stone-600 dark:text-stone-400 mb-3">
                  Share this invite code with family members:
                </p>

                <div className="flex items-center gap-3 mb-3">
                  <div className="flex h-9 flex-1 items-center rounded-lg bg-stone-900/[0.04] px-3 dark:bg-white/[0.05]">
                    <code className="font-mono text-sm tracking-wider text-stone-900 dark:text-stone-50">
                      {householdData.inviteCode}
                    </code>
                  </div>
                  <button
                    onClick={copyInviteCode}
                    className={buttonClass({ variant: 'primary' })}
                  >
                    {codeCopied ? (
                      <>
                        <CheckIcon className="w-4 h-4" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <ClipboardDocumentIcon className="w-4 h-4" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                <button
                  onClick={handleRegenerateInviteCode}
                  disabled={regeneratingCode}
                  className={buttonClass({ variant: 'secondary' })}
                >
                  {regeneratingCode ? (
                    <>
                      <Spinner className="size-4" />
                      Regenerating...
                    </>
                  ) : (
                    <>
                      <ArrowPathIcon className="w-4 h-4" />
                      Regenerate Code
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Leave Household */}
            <div className="rounded-lg border border-red-200 p-4 dark:border-red-900/60">
              <h4 className="font-medium text-red-900 dark:text-red-100 mb-2">
                Leave Household
              </h4>
              <p className="text-sm text-red-700 dark:text-red-300 mb-3">
                If you leave this household, you will lose access to all household recipes.{loseFriends}
              </p>
              <button
                onClick={handleLeaveHousehold}
                disabled={loading}
                className={buttonClass({ variant: 'destructive' })}
              >
                {loading ? (
                  <>
                    <Spinner className="size-4" />
                    Leaving...
                  </>
                ) : (
                  <>
                    <ExclamationTriangleIcon className="w-4 h-4" />
                    Leave Household
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          /* No Household - Create or Join */
          <div className="space-y-6">
            <div className="text-center py-6">
              <UserGroupIcon className="w-12 h-12 text-stone-400 dark:text-stone-600 mx-auto mb-3" />
              <h3 className="text-lg font-medium text-stone-900 dark:text-stone-50 mb-2">
                No Household Yet
              </h3>
              <p className="text-stone-600 dark:text-stone-400 mb-4">
                Create a household for your family or join an existing one.
              </p>
            </div>

            {/* Create Household */}
            <div className="border border-stone-200 dark:border-stone-700 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-medium text-stone-900 dark:text-stone-50">
                  Create New Household
                </h4>
                {!showCreateForm && (
                  <button
                    onClick={() => setShowCreateForm(true)}
                    className={buttonClass({ variant: 'primary' })}
                  >
                    <HomeIcon className="w-4 h-4" />
                    Create
                  </button>
                )}
              </div>

              {showCreateForm && (
                <form onSubmit={handleCreateHousehold} className="space-y-3">
                  <input
                    type="text"
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ name: e.target.value })}
                    placeholder="Household name (e.g., The Smith Family)"
                    className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
                    required
                    autoComplete="off"
                    autoCapitalize="words"
                    autoCorrect="off"
                    spellCheck="false"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={loading || !createForm.name.trim()}
                      className={buttonClass({ variant: 'primary' })}
                    >
                      {loading ? (
                        <>
                          <Spinner className="size-4" />
                          Creating...
                        </>
                      ) : (
                        <>
                          <HomeIcon className="w-4 h-4" />
                          Create
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateForm(false)
                        setCreateForm({ name: '' })
                      }}
                      className={buttonClass({ variant: 'ghost' })}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {!showCreateForm && (
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  Start a new household to share recipes with your family.
                </p>
              )}
            </div>

            {/* Join Household */}
            <div className="border border-stone-200 dark:border-stone-700 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-medium text-stone-900 dark:text-stone-50">
                  Join Existing Household
                </h4>
                {!showJoinForm && (
                  <button
                    onClick={() => setShowJoinForm(true)}
                    className={buttonClass({ variant: 'primary' })}
                  >
                    <UserPlusIcon className="w-4 h-4" />
                    Join
                  </button>
                )}
              </div>

              {showJoinForm && (
                <form onSubmit={handleJoinHousehold} className="space-y-3">
                  <input
                    type="text"
                    value={joinForm.inviteCode}
                    onChange={(e) => setJoinForm({ inviteCode: e.target.value })}
                    placeholder="Enter invite code"
                    className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors font-mono"
                    required
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={loading || !joinForm.inviteCode.trim()}
                      className={buttonClass({ variant: 'primary' })}
                    >
                      {loading ? (
                        <>
                          <Spinner className="size-4" />
                          Joining...
                        </>
                      ) : (
                        <>
                          <UserPlusIcon className="w-4 h-4" />
                          Join
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowJoinForm(false)
                        setJoinForm({ inviteCode: '' })
                      }}
                      className={buttonClass({ variant: 'ghost' })}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {!showJoinForm && (
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  Have an invite code? Use it to join a family household.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Account Actions */}
      <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
        <div className="flex items-center gap-3 mb-4">
          <ArrowRightOnRectangleIcon className="w-5 h-5 text-stone-400" aria-hidden="true" />
          <h2 className="text-heading text-stone-900 dark:text-stone-50">
            Account Actions
          </h2>
        </div>

        <div className="flex flex-wrap gap-3">
          {/* Change Google Account - Only show if user has Google ID */}
          {user.googleId && (
            <button
              onClick={handleChangeGoogleAccount}
              className={buttonClass({ variant: 'primary' })}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="currentColor"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="currentColor"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="currentColor"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="currentColor"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Change Google Account
            </button>
          )}

          {/* Sign Out */}
          <button
            onClick={handleLogout}
            className={buttonClass({ variant: 'secondary' })}
          >
            <ArrowRightOnRectangleIcon className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Footer Link */}
      <p className="text-sm text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-center gap-2 border-t border-stone-200 pt-6 pb-4 dark:border-stone-800">
        <span aria-hidden="true">•</span>
        <Link
          to="/about"
          className="font-medium text-accent-700 underline decoration-accent-300 underline-offset-4 hover:decoration-accent-600 dark:text-accent-300 dark:decoration-accent-700"
        >
          About Recipe Reaper & Bookmarklet
        </Link>
        <span aria-hidden="true">•</span>
      </p>
    </div>
  )
}

export default SettingsPage