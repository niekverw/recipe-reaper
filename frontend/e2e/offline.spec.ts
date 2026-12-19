import { test as base, expect } from '@playwright/test'
import { installApiMocks, makeRecipes } from './fixtures'

// Real service worker + real /uploads/mock.svg served by preview (see playwright.offline.config.ts).
const test = base

async function goOffline(page: import('@playwright/test').Page) {
  await page.unroute('**/api/**')
  await page.route('**/api/**', (route) => route.abort('internetdisconnected'))
  await page.context().setOffline(true)
}

test('recently viewed recipe and its image are readable offline', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })

  await page.goto('/recipe/r2')
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 2' })).toBeVisible()

  // Service worker active and in control, image cached by the runtime route
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(async () => {
    const c = await caches.open('recipe-images')
    return (await c.keys()).length
  }), { timeout: 15_000 }).toBeGreaterThan(0)
  // recent entry persisted
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const req = indexedDB.open('recipe-reaper')
    req.onsuccess = () => {
      const tx = req.result.transaction('kv').objectStore('kv').getAllKeys()
      tx.onsuccess = () => resolve((tx.result as string[]).some(k => String(k).startsWith('recent:')))
    }
  }))).toBe(true)

  await goOffline(page)
  await page.reload()

  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 2' })).toBeVisible()
  await expect(page.getByText(/Saved copy from/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy recipe' })).toBeDisabled()
  const img = page.locator('img[alt="Soup Recipe 2 image"]:visible').first()
  await expect(img).toBeVisible()
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
})

test('recipes page offline shows Recently viewed with a link to the saved recipe', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  await page.goto('/recipe/r4')
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 4' })).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 4' })).toBeVisible()

  await goOffline(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Recently viewed' })).toBeVisible()
  await page.getByRole('link', { name: /Soup Recipe 4/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 4' })).toBeVisible()
  await expect(page.getByText(/Saved copy from/)).toBeVisible()
})

// TODO: offline shopping list scenario once Task A's work is committed.
