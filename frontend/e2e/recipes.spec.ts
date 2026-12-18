import { test, expect } from './fixtures'

const cards = (page: import('@playwright/test').Page) => page.locator('a[href^="/recipe/"]')

test.describe('recipes page', () => {
  test('renders first page, count badge and loads the rest on scroll', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('40 recipes', { exact: true })).toBeVisible()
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
    await expect(page.getByText('8 recipes', { exact: true })).toBeVisible()
    await expect(cards(page)).toHaveCount(8)
    await expect(cards(page).filter({ hasNotText: 'Pasta' })).toHaveCount(0)
  })

  test('tag click adds tag= to URL and filters', async ({ page }) => {
    await page.goto('/')
    await expect(cards(page)).toHaveCount(24)
    await page.getByRole('button', { name: 'Tags', exact: true }).click()
    // Panel buttons come first in DOM order; card tag chips are also buttons
    await page.getByRole('button', { name: 'vegan', exact: true }).first().click()
    await expect(page).toHaveURL(/[?&]tag=vegan/)
    await expect(page.getByText('10 recipes', { exact: true })).toBeVisible()
    await expect(cards(page)).toHaveCount(10)
  })

  test('list view toggle', async ({ page }) => {
    await page.goto('/')
    await expect(cards(page)).toHaveCount(24)
    const grid = page.locator('div.grid.grid-cols-2').first()
    await expect(grid).toBeVisible()
    await page.getByRole('button', { name: 'List view' }).click()
    await expect(page.locator('div.grid.grid-cols-2').first()).toHaveCount(0)
    await expect(page.locator('h3 a[href^="/recipe/"]').first()).toBeVisible()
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

test('cards are a single link with no nested interactive elements', async ({ page }) => {
  await page.goto('/')
  await expect(cards(page)).toHaveCount(24)
  await expect(page.locator('a[href^="/recipe/"] button')).toHaveCount(0)
})

test('shows end-of-list message after loading everything', async ({ page }) => {
  await page.goto('/')
  await page.getByText(/About Recipe Reaper/).scrollIntoViewIfNeeded()
  await expect(cards(page)).toHaveCount(40)
  await expect(page.getByText("You've reached the end · 40 recipes")).toBeVisible()
})

test('no-matches empty state offers Clear filters', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder(/search/i).fill('zzzzzz')
  await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(cards(page)).toHaveCount(24)
  await expect(page.getByPlaceholder(/search/i)).toHaveValue('')
})

test.describe('no recipes at all', () => {
  test.use({ recipeSet: 'empty' })
  test('public visitor sees a neutral message', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'No recipes yet' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Add recipe' })).toHaveCount(0)
  })
})

test.describe('logged in', () => {
  test.use({ loggedIn: true })

  test('empty state offers Add recipe CTA', async ({ page }) => {
    await page.route('**/api/recipes?*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ recipes: [], total: 0 }) }), { times: 1 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'No recipes yet' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Add recipe' }).last()).toHaveAttribute('href', '/add-recipe')
  })
})

test.describe('mobile actions menu', () => {
  test.use({ loggedIn: true, recipeSet: 'editable' })

  test('opens with Duplicate/Edit/Delete and closes on Escape', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium', 'mobile only')
    await page.goto('/')
    const trigger = page.getByRole('button', { name: 'Actions for Soup Recipe 1', exact: true })
    await trigger.click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('menuitem')).toHaveText(['Duplicate', 'Edit', 'Delete'])
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await trigger.click()
    await page.mouse.click(5, 300)
    await expect(menu).toHaveCount(0)
    await trigger.click()
    await menu.getByRole('menuitem', { name: 'Edit' }).click()
    await expect(page).toHaveURL(/\/recipe\/r1\/edit$/)
  })

  test('Delete asks for confirmation, then removes the card and toasts', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium', 'mobile only')
    await page.goto('/')
    const card = page.getByRole('link', { name: /Soup Recipe 1$/ })
    await expect(card).toBeVisible()
    const trigger = page.getByRole('button', { name: 'Actions for Soup Recipe 1', exact: true })

    // Cancel keeps the card
    await trigger.click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    const dialog = page.getByRole('dialog', { name: 'Delete recipe?' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Soup Recipe 1')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    await expect(card).toBeVisible()

    // Confirm removes it
    await trigger.click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await dialog.getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('Recipe deleted')).toBeVisible()
    await expect(card).toHaveCount(0)
  })

  test('compact meta row is visible on mobile', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chromium', 'mobile only')
    await page.goto('/')
    await expect(page.locator('span:visible', { hasText: '30m' }).first()).toBeVisible()
  })
})
