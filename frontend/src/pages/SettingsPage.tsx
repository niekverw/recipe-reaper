import { useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRightOnRectangleIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../contexts/AuthContext'
import { generatePKCEPair } from '../utils/pkce'
import AlertBanner from '../components/AlertBanner'
import { getRandomSettingsHumor } from '../utils/humor'
import { Button } from '../components/ui/Button'
import GoogleIcon from '../components/GoogleIcon'
import { textLinkClass } from '../components/auth/formStyles'
import { SettingsCard, SettingsGroup } from '../components/settings/SettingRow'
import EmailRow from '../components/settings/EmailRow'
import NameRow from '../components/settings/NameRow'
import UsernameRow from '../components/settings/UsernameRow'
import PasswordRow from '../components/settings/PasswordRow'
import LanguageRow from '../components/settings/LanguageRow'
import { isStandalone, isMobileDevice, subscribe } from '../pwa/installPrompt'
import InstallAppRow from '../components/settings/InstallAppRow'
import AccountDataActions from '../components/settings/AccountDataActions'
import HouseholdSection from '../components/settings/HouseholdSection'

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
            <EmailRow />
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

        <AccountDataActions />

        <p className="text-sm text-stone-500 dark:text-stone-400">
          <Link to="/about" className={textLinkClass}>About</Link>
          {' · '}
          <Link to="/privacy" className={textLinkClass}>Privacy</Link>
        </p>
      </div>
    </div>
  )
}

export default SettingsPage
