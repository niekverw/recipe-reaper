import { useSyncExternalStore } from 'react'
import { Button } from '../ui/Button'
import { SettingRow } from './SettingRow'
import { subscribe, getDeferredPrompt, clearDeferredPrompt, isStandalone, isMobileDevice } from '../../pwa/installPrompt'
import { getInstallInstructions } from '../../pwa/installInstructions'

/** "Install the app" row. Phones and tablets only, hidden once installed. Ignores prompt dismissals. */
export default function InstallAppRow() {
  const deferred = useSyncExternalStore(subscribe, getDeferredPrompt)
  if (isStandalone() || !isMobileDevice()) return null

  if (deferred) {
    const install = async () => {
      try {
        await deferred.prompt()
        await deferred.userChoice
      } catch {
        // prompt failed: fall back to the manual steps
      } finally {
        clearDeferredPrompt()
      }
    }
    return (
      <SettingRow
        label="Install the app"
        value={<Button variant="ghost" size="sm" onClick={install} className="-ml-2.5">Install</Button>}
      />
    )
  }

  const { steps } = getInstallInstructions(navigator.userAgent)
  return (
    <SettingRow
      label="Install the app"
      value="Add Recipe Reaper to your home screen."
      actionText="Show steps"
      actionLabel="Show install steps"
      editor={(close) => (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700 dark:text-stone-300">
            {steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <Button variant="ghost" size="sm" onClick={close} className="-ml-2.5">Done</Button>
        </div>
      )}
    />
  )
}
