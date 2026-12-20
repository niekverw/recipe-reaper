import { describe, it, expect, beforeEach } from 'vitest'
import {
  shouldShowInstallPrompt, markFirstRecipeSaved, dismiss, isDismissed, isFormRoute,
  NOT_NOW_MS, CLOSE_MS, DISMISS_KEY, recordVisit, getVisitCount, VISIT_GAP_MS,
} from './installPrompt'

const DAY = 24 * 60 * 60 * 1000

beforeEach(() => {
  localStorage.clear()
})

describe('install prompt gating', () => {
  it('hidden until first recipe saved or a 2nd visit', () => {
    expect(shouldShowInstallPrompt('/', true)).toBe(false)
    markFirstRecipeSaved()
    expect(shouldShowInstallPrompt('/', true)).toBe(true)
  })

  it('hidden on form routes', () => {
    markFirstRecipeSaved()
    for (const p of ['/add-recipe', '/recipe/abc/edit', '/share-target']) {
      expect(isFormRoute(p)).toBe(true)
      expect(shouldShowInstallPrompt(p, true)).toBe(false)
    }
    expect(shouldShowInstallPrompt('/recipe/abc', true)).toBe(true)
  })

  it('hidden when standalone', () => {
    markFirstRecipeSaved()
    localStorage.setItem('pwa-installed', 'true')
    expect(shouldShowInstallPrompt('/', true)).toBe(false)
  })
})

describe('dismissal', () => {
  it('Not now lasts 30 days then expires', () => {
    markFirstRecipeSaved()
    const t = 1_000_000
    dismiss('notNow', t)
    expect(isDismissed(t + NOT_NOW_MS - 1)).toBe(true)
    expect(isDismissed(t + NOT_NOW_MS + 1)).toBe(false)
    expect(NOT_NOW_MS).toBe(30 * DAY)
  })

  it('close lasts 180 days', () => {
    const t = 1_000_000
    dismiss('close', t)
    expect(isDismissed(t + 179 * DAY)).toBe(true)
    expect(isDismissed(t + CLOSE_MS + 1)).toBe(false)
  })

  it('migrates legacy keys', () => {
    markFirstRecipeSaved()
    localStorage.setItem('pwa-install-dismissed', 'true')
    expect(shouldShowInstallPrompt('/', true)).toBe(false)
    expect(localStorage.getItem('pwa-install-dismissed')).toBeNull()
    expect(JSON.parse(localStorage.getItem(DISMISS_KEY)!).until).toBeGreaterThan(Date.now() + 179 * DAY)
  })

  it('migrates legacy temporary dismissal and ignores expired ones', () => {
    const future = Date.now() + 5 * DAY
    localStorage.setItem('pwa-install-dismissed-temporarily', String(future))
    expect(isDismissed()).toBe(true)
    expect(JSON.parse(localStorage.getItem(DISMISS_KEY)!).until).toBe(future)
    localStorage.clear()
    localStorage.setItem('pwa-install-dismissed-temporarily', String(Date.now() - DAY))
    expect(isDismissed()).toBe(false)
    expect(localStorage.getItem('pwa-install-dismissed-temporarily')).toBeNull()
  })
})

describe('visit counting', () => {
  it('counts a new visit only after more than 30 minutes', () => {
    const t = 10_000_000
    recordVisit(t)
    expect(getVisitCount()).toBe(1)
    recordVisit(t + VISIT_GAP_MS - 1000)
    expect(getVisitCount()).toBe(1)
    recordVisit(t + VISIT_GAP_MS - 1000 + VISIT_GAP_MS + 1000)
    expect(getVisitCount()).toBe(2)
  })

  it('eligible from the 2nd visit without saving a recipe', () => {
    recordVisit(1_000_000)
    expect(shouldShowInstallPrompt('/', true)).toBe(false)
    recordVisit(1_000_000 + 2 * VISIT_GAP_MS)
    expect(shouldShowInstallPrompt('/', true)).toBe(true)
  })

  it('never for signed-out visitors, even with the old flag', () => {
    markFirstRecipeSaved()
    recordVisit(1_000_000)
    recordVisit(1_000_000 + 2 * VISIT_GAP_MS)
    expect(shouldShowInstallPrompt('/', false)).toBe(false)
  })

  it('dismissal is still respected for visit-based eligibility', () => {
    recordVisit(1_000_000)
    recordVisit(1_000_000 + 2 * VISIT_GAP_MS)
    dismiss('notNow')
    expect(shouldShowInstallPrompt('/', true)).toBe(false)
  })
})
