import { useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRightOnRectangleIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../contexts/AuthContext'
import { generatePKCEPair } from '../utils/pkce'
import AlertBanner from '../components/AlertBanner'
import { getRandomSettingsHumor } from '../utils/humor'
import { Button } from '../components/ui/Button'
import { textLinkClass } from '../components/auth/formStyles'
import { SettingRow, SettingsCard, SettingsGroup, Visibility } from '../components/settings/SettingRow'
import NameRow from '../components/settings/NameRow'
import UsernameRow from '../components/settings/UsernameRow'
import PasswordRow from '../components/settings/PasswordRow'
import LanguageRow from '../components/settings/LanguageRow'
import { isStandalone, isMobileDevice, subscribe } from '../pwa/installPrompt'
import InstallAppRow from '../components/settings/InstallAppRow'
import HouseholdSection from '../components/settings/HouseholdSection'

const GoogleIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" {...props}>
    <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
)

function SettingsPage() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const showInstall = useSyncExternalStore(subscribe, () => !isStandalone() && isMobileDevice())
  const [humor] = useState(getRandomSettingsHumor)

  const handleLogout = async () => {
    try {
      await logout()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sign out')
    }
  }

  const handleChangeGoogleAccount = async () => {
    try {
      const { codeVerifier, codeChallenge } = await generatePKCEPair()
      const baseUrl = import.meta.env.VITE_API_BASE_URL || `${window.location.origin}/api`
      window.location.href = `${baseUrl}/auth/google?prompt=select_account&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&code_verifier=${encodeURIComponent(codeVerifier)}`
    } catch (err) {
      console.error('Failed to generate PKCE pair:', err)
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
    <div className="mx-auto max-w-3xl px-4 pt-5 pb-8 sm:pt-8">
      <div className="mb-8 border-b border-stone-200 pb-5 dark:border-stone-800">
        <h1 className="text-title text-stone-900 dark:text-stone-50">Settings</h1>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{humor}</p>
      </div>

      {error && <AlertBanner variant="error" description={error} onDismiss={() => setError(null)} className="mb-6" />}

      <div className="space-y-8">
        <SettingsGroup id="settings-account" title="Account">
          <SettingsCard>
            <NameRow />
            <UsernameRow startEditing={location.hash === '#username'} />
            <SettingRow
              label="Email"
              visibility={<Visibility kind="private">Only you and the people in your household. Never shown to anyone else.</Visibility>}
              value={
                <>
                  {user.email}
                  {user.googleId && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                      <GoogleIcon className="size-3" aria-hidden="true" />
                      Signed in with Google
                    </span>
                  )}
                </>
              }
            />
            <PasswordRow />
          </SettingsCard>
        </SettingsGroup>

        {showInstall && (
          <SettingsGroup id="settings-app" title="App">
            <SettingsCard>
              <InstallAppRow />
            </SettingsCard>
          </SettingsGroup>
        )}

        <SettingsGroup id="settings-recipes" title="Recipes">
          <SettingsCard>
            <LanguageRow />
          </SettingsCard>
        </SettingsGroup>

        <HouseholdSection />

        <div className="flex flex-wrap items-center gap-2 border-t border-stone-200 pt-6 dark:border-stone-800">
          <Button variant="secondary" icon={ArrowRightOnRectangleIcon} onClick={handleLogout}>Sign out</Button>
          {user.googleId && (
            <Button variant="ghost" icon={GoogleIcon} onClick={handleChangeGoogleAccount}>Switch Google account</Button>
          )}
        </div>

        <p className="text-sm text-stone-500 dark:text-stone-400">
          <Link to="/about" className={textLinkClass}>About, bookmarklet and Chrome extension</Link>
        </p>
      </div>
    </div>
  )
}

export default SettingsPage
