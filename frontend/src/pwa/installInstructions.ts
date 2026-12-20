// Manual "add to home screen" steps, shared by the install prompt and Settings.

export interface InstallInstructions {
  title: string
  steps: string[]
}

export function isChromeLike(ua: string) {
  return /Chrome/.test(ua) && !/Edge/.test(ua) && !/iPad|iPhone|iPod/.test(ua)
}

export function getInstallInstructions(ua: string): InstallInstructions {
  const title = 'To install the app'
  if (/iPad|iPhone|iPod/.test(ua)) {
    return {
      title,
      steps: ['Tap ⋯ or the Share button', 'Select "Add to Home Screen"', 'Tap "Add" to confirm'],
    }
  }
  if (/Chrome/.test(ua) && !/Edge/.test(ua)) {
    return {
      title,
      steps: ['Tap the menu (⋮) in the top right', 'Select "Add to Home screen"', 'Tap "Add" to confirm'],
    }
  }
  if (/Firefox/.test(ua)) {
    return {
      title,
      steps: ['Tap the menu (⋮) in the top right', 'Select "Install"', 'Tap "Add" to confirm'],
    }
  }
  return { title, steps: ['Look for an "Install" or "Add to Home Screen" option in your browser menu'] }
}
