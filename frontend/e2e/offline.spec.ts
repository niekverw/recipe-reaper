import { test as base, expect, type Page, type Route } from '@playwright/test'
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
  await expect(page.getByRole('button', { name: 'Save to my recipes' })).toBeDisabled()
  const img = page.locator('img[alt="Soup Recipe 2 image"]:visible').first()
  await expect(img).toBeVisible()
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
})

test('recipes page offline shows the saved recipes as tiles', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  await page.goto('/recipe/r4')
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 4' })).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 4' })).toBeVisible()

  await goOffline(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 3, name: 'Soup Recipe 4' })).toBeVisible()
  await page.getByRole('link', { name: /Soup Recipe 4/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 4' })).toBeVisible()
  await expect(page.getByText(/Saved copy from/)).toBeVisible()
})

// ---- Offline shopping list ----

interface MockItem { id: string; ingredient: string; isCompleted: boolean; userId: string; createdAt: string; updatedAt: string }
interface SeenRequest { method: string; path: string; headers: Record<string, string>; body: any }

const USERS = {
  me: { id: 'me', email: 'me@example.com', displayName: 'Me', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' },
  other: { id: 'other', email: 'other@example.com', displayName: 'Other', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' },
}

/** Stateful mock of auth + shopping-list endpoints, layered over installApiMocks (routes registered later win). */
async function installShoppingMocks(page: Page) {
  const lists: Record<string, MockItem[]> = {
    me: ['Milk', 'Eggs', 'Bread'].map((ingredient, i) => ({
      id: `s${i + 1}`, ingredient, isCompleted: false, userId: 'me',
      createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z',
    })),
    other: [{ id: 'o1', ingredient: 'Bananas', isCompleted: false, userId: 'other',
      createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z' }],
  }
  const mock = {
    current: 'me' as keyof typeof USERS | null,
    offline: false,
    requests: [] as SeenRequest[],
    lists,
  }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

  await page.route('**/api/**', async (route) => {
    if (mock.offline) return route.abort('internetdisconnected')
    const req = route.request()
    const path = new URL(req.url()).pathname.replace(/^\/api/, '')
    const method = req.method()
    const me = mock.current

    if (path === '/auth/status') return json(route, me ? { authenticated: true, user: USERS[me] } : { authenticated: false })
    if (path === '/auth/logout' && method === 'POST') { mock.current = null; return json(route, { message: 'ok' }) }
    if (path === '/auth/login' && method === 'POST') {
      const { identifier } = req.postDataJSON()
      const found = (Object.keys(USERS) as (keyof typeof USERS)[]).find(k => USERS[k].email === identifier)
      if (!found) return json(route, { error: { message: 'Invalid credentials' } }, 401)
      mock.current = found
      return json(route, { user: USERS[found] })
    }
    if (!path.startsWith('/shopping-list')) return route.fallback()

    if (!me) return json(route, { error: { message: 'Unauthorized' } }, 401)
    const list = lists[me]
    if (method === 'GET') return json(route, list)

    mock.requests.push({ method, path, headers: req.headers(), body: req.postDataJSON() })
    const id = path.split('/')[2]
    if (method === 'POST') {
      const { ingredients, clientId } = req.postDataJSON()
      const created = (ingredients as string[]).map((ingredient, i): MockItem => ({
        id: ingredients.length === 1 && clientId ? clientId : `srv-${list.length + i}`,
        ingredient, isCompleted: false, userId: me,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      }))
      list.unshift(...created)
      return json(route, { message: 'added', items: created }, 201)
    }
    const idx = list.findIndex(x => x.id === id)
    if (idx === -1) return json(route, { error: { message: 'Not found' } }, 404)
    if (method === 'PUT') {
      list[idx] = { ...list[idx], isCompleted: !!req.postDataJSON().isCompleted }
      return json(route, list[idx])
    }
    if (method === 'DELETE') { list.splice(idx, 1); return json(route, { message: 'deleted' }) }
    return route.fallback()
  })
  return mock
}

test('shopping list works offline, queues changes, and syncs them in order on reconnect', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  const mock = await installShoppingMocks(page)

  await page.goto('/shopping-list')
  await expect(page.getByText('Milk', { exact: true })).toBeVisible()
  await expect(page.getByText(/Last synced/)).toBeVisible() // snapshot persisted
  await page.evaluate(() => navigator.serviceWorker.ready)

  // Offline + reload: list renders from the persisted snapshot
  mock.offline = true
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByText('Milk', { exact: true })).toBeVisible()
  await expect(page.getByText('Eggs', { exact: true })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: "You're offline" })).toBeVisible()
  await expect(page.getByLabel('Pending sync')).toHaveCount(0)

  // add, toggle, delete -> three pending badges
  await page.getByPlaceholder('Add item to shopping list...').fill('Apples')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Apples', { exact: true })).toBeVisible()

  await page.getByLabel('Milk', { exact: true }).check({ force: true })
  await expect(page.locator('#shopping-item-s1')).toBeChecked()

  const eggsRow = page.locator('div.group', { hasText: 'Eggs' })
  await eggsRow.getByRole('button', { name: 'Delete item' }).click()
  await expect(page.getByText('Eggs', { exact: true })).toHaveCount(0)

  await expect(page.getByLabel('Pending sync')).toHaveCount(2) // Apples (add) + Milk (toggle); Eggs is gone
  await expect(page.getByRole('status').filter({ hasText: '3 changes waiting to sync' })).toBeVisible()
  expect(mock.requests).toHaveLength(0) // nothing leaked while offline

  // Pending ops survive a reload while offline
  await page.reload()
  await expect(page.getByText('Apples', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Pending sync')).toHaveCount(2)

  // Reconnect
  mock.offline = false
  await page.context().setOffline(false)

  await expect.poll(() => mock.requests.map(r => r.method), { timeout: 20_000 }).toEqual(['POST', 'PUT', 'DELETE'])
  const [post, put, del] = mock.requests
  expect(post.path).toBe('/shopping-list')
  expect(post.headers['idempotency-key']).toBeTruthy()
  expect(post.body.ingredients).toEqual(['Apples'])
  expect(post.body.clientId).toBeTruthy()
  expect(put.path).toBe('/shopping-list/s1')
  expect(put.body).toEqual({ isCompleted: true })
  expect(put.headers['idempotency-key']).toBeTruthy()
  expect(del.path).toBe('/shopping-list/s2')
  expect(del.headers['idempotency-key']).toBeTruthy()
  expect(new Set([post, put, del].map(r => r.headers['idempotency-key'])).size).toBe(3)

  await expect(page.getByLabel('Pending sync')).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: /offline|waiting to sync|Syncing/ })).toHaveCount(0)
  await expect(page.getByText('Apples', { exact: true })).toBeVisible()
  await expect(page.getByText('Eggs', { exact: true })).toHaveCount(0)
  expect(mock.lists.me.map(i => i.ingredient).sort()).toEqual(['Apples', 'Bread', 'Milk'])
})

test('logging out and in as a different user shows none of the previous shopping list data', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  const mock = await installShoppingMocks(page)

  await page.goto('/shopping-list')
  await expect(page.getByText('Milk', { exact: true })).toBeVisible()
  await expect(page.getByText(/Last synced/)).toBeVisible()

  await page.goto('/settings')
  await page.getByRole('button', { name: 'Sign Out' }).click()
  await expect.poll(() => mock.current).toBeNull()

  await page.goto('/login')
  await page.getByLabel('Username or email').fill('other@example.com')
  await page.getByLabel('Password').fill('secret123')
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect.poll(() => mock.current).toBe('other')

  await page.goto('/shopping-list')
  await expect(page.getByText('Bananas', { exact: true })).toBeVisible()
  await expect(page.getByText('Milk')).toHaveCount(0)
  await expect(page.getByText('Bread')).toHaveCount(0)

  // Even from the persisted snapshot (offline), nothing of the previous user is there
  mock.offline = true
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByText('Bananas', { exact: true })).toBeVisible()
  await expect(page.getByText('Milk')).toHaveCount(0)
  await expect(page.getByText('Eggs')).toHaveCount(0)
})

// ---- Reopening, the household library, a silent server ----

const storedKeys = (page: Page) => page.evaluate(() => new Promise<string[]>((resolve) => {
  const req = indexedDB.open('recipe-reaper')
  req.onsuccess = () => {
    const tx = req.result.transaction('kv').objectStore('kv').getAllKeys()
    tx.onsuccess = () => resolve((tx.result as string[]).map(String))
  }
}))

/** Open a page and wait until the service worker controls it. */
async function openControlled(page: Page, url: string) {
  await page.goto(url)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.evaluate(() => navigator.serviceWorker.ready)
}

test('a closed app reopens offline with the saved recipe', async ({ page, context }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  await openControlled(page, '/recipe/r2')
  await expect.poll(() => storedKeys(page)).toContain('recent:me')
  await page.close()

  await context.setOffline(true)
  const reopened = await context.newPage()
  await reopened.route('**/api/**', (route) => route.abort('internetdisconnected'))
  await reopened.goto('/recipe/r2')
  await expect(reopened.getByRole('heading', { level: 1, name: 'Soup Recipe 2' })).toBeVisible()
  await expect(reopened.getByText(/Saved copy from/)).toBeVisible()
})

test('losing the connection in an open app keeps the tiles and search works', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  await page.goto('/recipe/r2')
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 2' })).toBeVisible()
  await page.getByRole('link', { name: 'Recipes', exact: true }).first().click()
  await expect(page.getByRole('heading', { level: 3, name: 'Soup Recipe 1', exact: true })).toBeVisible()

  await goOffline(page)
  await page.getByPlaceholder(/Search/).fill('recipe 2')
  await expect(page.getByRole('heading', { level: 3, name: 'Soup Recipe 2', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: 'Soup Recipe 1', exact: true })).toHaveCount(0)
})

test('a household recipe that was never opened is readable offline', async ({ page }) => {
  const recipes = makeRecipes(6)
  await installApiMocks(page, recipes, { loggedIn: true, mockUploads: false })
  // The library asks for full recipes, unlike the recipes page
  await page.route(/\/api\/recipes\?(?!.*fields=)/, (route) => route.fulfill({
    json: {
      total: recipes.length,
      recipes: recipes.map(r => ({ ...r, ingredients: ['3 leeks'], instructions: ['Simmer.'] })),
    },
  }))
  await openControlled(page, '/')
  await expect.poll(() => storedKeys(page), { timeout: 15_000 }).toContain('library:me')

  await goOffline(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 3, name: 'Soup Recipe 3' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(6)
  await page.getByPlaceholder(/Search/).fill('leeks')
  await page.getByRole('link', { name: /Soup Recipe 3/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 3' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: '3 leeks' })).toBeVisible()
})

test('a server that never answers still starts the app from the saved data', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  await openControlled(page, '/recipe/r2')
  await expect.poll(() => storedKeys(page)).toContain('recent:me')

  await page.route('**/api/**', () => new Promise<void>(() => {}))
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 2' })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText(/Saved copy from/)).toBeVisible()
})

test('add all to shopping list works offline and syncs later', async ({ page }) => {
  await installApiMocks(page, makeRecipes(), { loggedIn: true, mockUploads: false })
  const mock = await installShoppingMocks(page)
  await openControlled(page, '/recipe/r2')
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Recipe 2' })).toBeVisible()

  mock.offline = true
  await page.context().setOffline(true)
  await page.getByRole('button', { name: /to shopping list/i }).click()
  await expect(page.getByText("Saved. It will sync when you're online.")).toBeVisible()
  expect(mock.requests).toHaveLength(0)

  mock.offline = false
  await page.context().setOffline(false)
  await expect.poll(() => mock.requests.length, { timeout: 20_000 }).toBe(3)
  expect(mock.requests.map(r => r.body.ingredients)).toEqual([['200g pasta'], ['2 tbsp olive oil'], ['1 clove garlic']])
  expect(new Set(mock.requests.map(r => r.headers['idempotency-key'])).size).toBe(3)
  await expect(page.getByRole('status').filter({ hasText: /waiting to sync|Syncing/ })).toHaveCount(0)
})
