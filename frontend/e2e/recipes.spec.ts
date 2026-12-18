import { test, expect } from './fixtures'

const cards = (page: import('@playwright/test').Page) => page.locator('a[href^="/recipe/"]')

test.describe('recipes page', () => {
  test('renders first page, count badge and loads the rest on scroll', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('40 recipes')).toBeVisible()
    await expect(cards(page)).toHaveCount(24)

    await page.getByText(/About Recipe Reaper/).scrollIntoViewIfNeeded()
    await expect(cards(page)).toHaveCount(40)
  })

  test('search filters via the server (debounced)', async ({ page }) => {
    await page.goto('/')
    await expect(cards(page)).toHaveCount(24)
    const requested = page.waitForRequest((r) => r.url().includes('/api/recipes?') && r.url().includes('search=pasta'))
    await page.getByPlaceholder(/search/i).fill('pasta')
    await requested
    await expect(page.getByText('8 recipes')).toBeVisible()
    await expect(cards(page)).toHaveCount(8)
    await expect(cards(page).filter({ hasNotText: 'Pasta' })).toHaveCount(0)
  })

  test('tag click adds tag= to URL and filters', async ({ page }) => {
    await page.goto('/')
    await expect(cards(page)).toHaveCount(24)
    // The Tags toggle is icon-only on mobile (no accessible name), so take the first button in the filter bar
    await page.locator('div.flex-wrap:has(input[type="search"]) > button').first().click()
    // Panel buttons come first in DOM order; card tag chips are also buttons
    await page.getByRole('button', { name: 'vegan', exact: true }).first().click()
    await expect(page).toHaveURL(/[?&]tag=vegan/)
    await expect(page.getByText('10 recipes')).toBeVisible()
    await expect(cards(page)).toHaveCount(10)
  })

  test('list view toggle', async ({ page }) => {
    await page.goto('/')
    await expect(cards(page)).toHaveCount(24)
    const grid = page.locator('div.grid.grid-cols-2').first()
    await expect(grid).toBeVisible()
    await page.getByRole('button', { name: 'List view' }).click()
    await expect(page.locator('div.grid.grid-cols-2').first()).toHaveCount(0)
    await expect(cards(page).first().locator('h3')).toBeVisible()
    await page.getByRole('button', { name: 'Grid view' }).click()
    await expect(grid).toBeVisible()
  })

  test('clicking a card opens the recipe detail', async ({ page }) => {
    await page.goto('/')
    await cards(page).first().click()
    await expect(page).toHaveURL(/\/recipe\/r1$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 1' })).toBeVisible()
  })
})
