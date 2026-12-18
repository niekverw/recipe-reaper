import { test, expect } from './fixtures'

for (const path of ['/', '/about', '/login']) {
  test(`${path} renders without console errors`, async ({ page }) => {
    const errors: string[] = []
    // Benign: tests run with serviceWorkers:'block', so the app's SW registration rejects.
    const benign = /Service worker registration failed/
    page.on('console', (m) => { if (m.type() === 'error' && !benign.test(m.text())) errors.push(m.text()) })
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.locator('main h1').first()).toBeAttached()
    await page.waitForLoadState('networkidle')
    expect(errors).toEqual([])
  })
}

test('theme toggle adds and removes the dark class', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'))
  await page.goto('/')
  const html = page.locator('html')
  await expect(html).not.toHaveClass(/dark/)
  await page.getByTitle(/Switch to dark theme/).click()
  await expect(html).toHaveClass(/dark/)
  await page.getByTitle(/Switch to light theme/).click()
  await expect(html).not.toHaveClass(/dark/)
})
