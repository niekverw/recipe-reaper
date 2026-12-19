import { useState, useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { XMarkIcon, DevicePhoneMobileIcon } from '@heroicons/react/24/outline'
import {
  subscribe,
  getDeferredPrompt,
  clearDeferredPrompt,
  dismiss,
  shouldShowInstallPrompt,
} from '../pwa/installPrompt'

function PWAInstallPrompt() {
  const { pathname } = useLocation()
  // Re-render whenever the module state changes (deferred prompt, flag, dismissal)
  const deferredPrompt = useSyncExternalStore(subscribe, getDeferredPrompt)
  const [, force] = useState(0)
  const [browserInfo, setBrowserInfo] = useState<{
    isIOS: boolean
    isSafari: boolean
    isChrome: boolean
    isFirefox: boolean
  }>({ isIOS: false, isSafari: false, isChrome: false, isFirefox: false })

  useEffect(() => {
    const ua = navigator.userAgent
    const isIOS = /iPad|iPhone|iPod/.test(ua)
    const isSafari = /Safari/.test(ua) && !/Chrome/.test(ua) && !/Firefox/.test(ua)
    const isChrome = /Chrome/.test(ua) && !/Edge/.test(ua)
    const isFirefox = /Firefox/.test(ua)
    setBrowserInfo({ isIOS, isSafari, isChrome, isFirefox })
    return subscribe(() => force((n) => n + 1))
  }, [])

  const eligible = shouldShowInstallPrompt(pathname)
  const showPrompt = eligible && !!deferredPrompt
  // Browsers without beforeinstallprompt (iOS, Firefox, ...) get manual steps
  const showManualPrompt = eligible && !deferredPrompt && !browserInfo.isChrome

  const handleInstallClick = async () => {
    if (!deferredPrompt) return
    void deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    clearDeferredPrompt()
    if (choice.outcome === 'dismissed') dismiss('notNow')
  }

  const handleDismiss = (temporary = false) => {
    dismiss(temporary ? 'notNow' : 'close')
  }

  const getInstallInstructions = () => {
    const { isIOS, isChrome, isFirefox } = browserInfo

    if (isIOS) {
      return {
        title: "To Install App",
        steps: [
          "Tap the Share button",
          "Select \"Add to Home Screen\"",
          "Tap \"Add\" to confirm"
        ]
      }
    } else {
      if (isChrome) {
        return {
          title: "To Install App",
          steps: [
            "Tap the menu (⋮) in the top right",
            "Select \"Add to Home screen\"",
            "Tap \"Add\" to confirm"
          ]
        }
      } else if (isFirefox) {
        return {
          title: "To Install App",
          steps: [
            "Tap the menu (⋮) in the top right",
            "Select \"Install\"",
            "Tap \"Add\" to confirm"
          ]
        }
      } else {
        return {
          title: "To Install App",
          steps: [
            "Look for an \"Install\" option in your browser menu",
            ""
          ]
        }
      }
    }
  }

  return (
    <>
      {/* Install prompt for browsers with beforeinstallprompt */}
      {showPrompt && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-sm z-50">
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg p-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0">
                <DevicePhoneMobileIcon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-1">
                  Add to Home Screen
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                  Install Recipe Reaper for quick access to your recipes
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={handleInstallClick}
                    className="text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded transition-colors"
                  >
                    Install
                  </button>
                  <button
                    onClick={() => handleDismiss(true)}
                    className="text-xs font-medium text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                  >
                    Not now
                  </button>
                </div>
              </div>
              <button
                onClick={() => handleDismiss(false)}
                className="flex-shrink-0 p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                aria-label="Close"
              >
                <XMarkIcon className="w-4 h-4 text-gray-400" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Install Instructions */}
      {showManualPrompt && (() => {
        const instructions = getInstallInstructions()
        return (
          <div className="fixed bottom-4 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-sm z-50">
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg p-4">
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0">
                  <DevicePhoneMobileIcon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-1">
                    {instructions.title}
                  </h3>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                    To install Recipe Reaper:
                  </p>
                  <div className="text-xs text-gray-600 dark:text-gray-400 mb-3 space-y-1">
                    {instructions.steps.map((step, index) => (
                      <div key={index}>{index + 1}. {step}</div>
                    ))}
                  </div>
                  <button
                    onClick={() => handleDismiss(true)}
                    className="text-xs font-medium text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                  >
                    Got it
                  </button>
                </div>
                <button
                  onClick={() => handleDismiss(false)}
                  className="flex-shrink-0 p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  aria-label="Close"
                >
                  <XMarkIcon className="w-4 h-4 text-gray-400" />
                </button>
              </div>
            </div>
          </div>
        )
      })()}
    </>
  )
}

export default PWAInstallPrompt