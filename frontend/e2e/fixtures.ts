import { test as base, expect, type Page, type Route } from '@playwright/test'

export interface MockRecipe {
  id: string
  name: string
  description: string
  image?: string
  tags: string[]
  visibility: 'household' | 'friends' | 'public'
  userId: string
  householdId?: string
  prepTimeMinutes: number
  cookTimeMinutes: number
  totalTimeMinutes: number
  servings: number
  createdAt: string
  updatedAt: string
  canEdit: boolean
}

const TAG_POOL = ['dinner', 'vegan', 'quick', 'dessert']

/** 40 deterministic summaries; 'Pasta' recipes are every 5th (8 total). */
export function makeRecipes(count = 40): MockRecipe[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1
    const pasta = n % 5 === 0
    return {
      id: `r${n}`,
      name: pasta ? `Pasta Recipe ${n}` : `Soup Recipe ${n}`,
      description: `Description for recipe ${n}`,
      image: n % 2 === 0 ? '/uploads/mock.svg' : undefined,
      tags: [TAG_POOL[i % TAG_POOL.length]],
      visibility: 'public',
      userId: 'someone',
      prepTimeMinutes: 10,
      cookTimeMinutes: 20,
      totalTimeMinutes: 30,
      servings: 4,
      // descending so default sort (recent) keeps id order
      createdAt: new Date(Date.UTC(2025, 0, 1) - i * 86_400_000).toISOString(),
      updatedAt: new Date(Date.UTC(2025, 0, 1) - i * 86_400_000).toISOString(),
      canEdit: false,
    }
  })
}

const REAL_NAMES = [
  'Slow-Roasted Lamb Shoulder with Rosemary, Garlic and Anchovy Butter',
  'Creamy Tuscan Chicken with Sun-Dried Tomatoes and Baby Spinach',
  'Grandma\'s Famous Sunday Beef Stew with Red Wine and Root Vegetables',
  'Quick Weeknight Vegetarian Pad Thai',
  'Thai Green Curry with Aubergine, Bamboo Shoots and Fresh Thai Basil',
  'Lemon Ricotta Pancakes with Blueberry Compote and Maple Syrup',
  'Smoky Black Bean Chili',
  'Crispy Skin Salmon with Miso Glazed Greens and Sesame Rice Bowls',
  'Classic Italian Tiramisu with Mascarpone and Espresso-Soaked Savoiardi',
  'Overnight Sourdough Focaccia with Cherry Tomatoes, Olives and Sea Salt',
  'One-Pot Mediterranean Chickpea and Spinach Stew with Harissa',
  'Honey Garlic Glazed Chicken Thighs with Roasted Broccolini',
]
const REAL_DESC =
  'A deeply flavourful dish that is perfect for feeding a crowd on a cold evening. The ingredients are simple, the method is forgiving, and the leftovers taste even better the next day, so make a double batch and freeze half for later.'
const REAL_TAGS = [
  [], ['vegetarian'], ['quick weeknight', 'vegetarian', 'gluten-free'],
  ['dinner', 'comfort food', 'slow cooker', 'make-ahead', 'freezer-friendly', 'family', 'winter', 'beef'],
  ['vegan', 'gluten-free'], ['dessert', 'italian', 'no-bake', 'party', 'coffee', 'classic'],
  ['quick'], ['breakfast', 'brunch', 'sweet'],
]
const REAL_TIMES = [5, 25, 45, 75, 90, 150, 240, 60]
const REAL_SERVINGS = [1, 2, 4, 6, 8, 12, 4, 3]

/** 24 recipes with long names/descriptions, varied tags/times/servings/privacy. */
export function makeRealisticRecipes(): MockRecipe[] {
  return Array.from({ length: 24 }, (_, i) => {
    const total = REAL_TIMES[i % REAL_TIMES.length]
    const date = new Date(Date.UTC(2025, 0, 1) - i * 86_400_000 * 9).toISOString()
    return {
      id: `r${i + 1}`,
      name: REAL_NAMES[i % REAL_NAMES.length],
      description: i % 5 === 3 ? 'Short and sweet.' : REAL_DESC,
      image: i % 4 === 1 ? undefined : '/uploads/mock.svg',
      tags: REAL_TAGS[i % REAL_TAGS.length],
      visibility: i % 3 === 0 ? 'public' : 'household',
      householdId: i % 3 === 1 ? 'h1' : undefined,
      userId: 'someone',
      prepTimeMinutes: Math.min(15, total),
      cookTimeMinutes: Math.max(0, total - 15),
      totalTimeMinutes: total,
      servings: REAL_SERVINGS[i % REAL_SERVINGS.length],
      createdAt: date,
      updatedAt: date,
      canEdit: i % 2 === 0,
    }
  })
}

export const ALL_TAGS = TAG_POOL

export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#9ca3af"/></svg>'

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

const MOCK_USER = {
  id: 'me',
  email: 'me@example.com',
  displayName: 'Me',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

export async function installApiMocks(
  page: Page,
  recipes: MockRecipe[] = makeRecipes(),
  opts: { loggedIn?: boolean; mockUploads?: boolean } = {},
) {
  // The offline spec serves a real /uploads/mock.svg so the service worker can cache it
  if (opts.mockUploads !== false) {
    await page.route('**/uploads/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }))
  }

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api/, '')
    const method = route.request().method()

    if (path === '/auth/status') return json(route, opts.loggedIn ? { authenticated: true, user: MOCK_USER } : { authenticated: false })
    if (path === '/households/current') return json(route, { household: null })
    if (path === '/recipes/tags') return json(route, { tags: ALL_TAGS })

    if (path === '/recipes' && method === 'GET') {
      const q = url.searchParams
      const limit = Number(q.get('limit') ?? recipes.length)
      const offset = Number(q.get('offset') ?? 0)
      const search = (q.get('search') ?? '').toLowerCase()
      const tags = (q.get('tags') ?? '').split(',').filter(Boolean)
      const filtered = recipes.filter(
        (r) =>
          (!search || r.name.toLowerCase().includes(search) || r.description.toLowerCase().includes(search)) &&
          tags.every((t) => r.tags.includes(t)),
      )
      return json(route, { recipes: filtered.slice(offset, offset + limit), total: filtered.length })
    }

    const detail = path.match(/^\/recipes\/([^/]+)$/)
    if (detail && method === 'GET') {
      const r = recipes.find((x) => x.id === detail[1])
      if (!r) return json(route, { error: { message: 'Not found' } }, 404)
      return json(route, {
        recipe: {
          ...r,
          ingredients: ['200g pasta', '2 tbsp olive oil', '1 clove garlic'],
          instructions: ['Boil the pasta.', 'Fry the garlic.', 'Combine and serve.'],
        },
      })
    }

    if (detail && method === 'DELETE') {
      const i = recipes.findIndex((x) => x.id === detail[1])
      if (i === -1) return json(route, { error: { message: 'Not found' } }, 404)
      recipes.splice(i, 1)
      return json(route, { message: 'Recipe deleted' })
    }

    // Anything unmocked: fail loudly rather than hitting a nonexistent backend
    return json(route, { error: { message: `Unmocked ${method} ${path}` } }, 404)
  })
}

export const test = base.extend<{ recipes: MockRecipe[]; recipeSet: 'default' | 'empty' | 'editable' | 'realistic'; loggedIn: boolean; mockApi: void }>({
  recipeSet: ['default', { option: true }],
  recipes: async ({ recipeSet }, use) => {
    if (recipeSet === 'empty') return use([])
    if (recipeSet === 'realistic') return use(makeRealisticRecipes())
    const all = makeRecipes()
    return use(recipeSet === 'editable' ? all.map((r) => ({ ...r, canEdit: true })) : all)
  },
  loggedIn: [false, { option: true }],
  mockApi: [
    async ({ page, recipes, loggedIn }, use) => {
      await installApiMocks(page, recipes, { loggedIn })
      await use()
    },
    { auto: true },
  ],
})

export { expect }
