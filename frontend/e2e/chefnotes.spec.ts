import { test } from './fixtures'

// Chef's notes captures: SCREENSHOTS=1 SCREENS_DIR=chefnotes-after npx playwright test chefnotes --project=desktop-chromium
test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to capture screenshots')
test.skip(({ isMobile }) => isMobile, 'viewport driven')

const outDir = process.env.SCREENS_DIR ?? 'chefnotes'

const NOTES = {
  v: 2,
  keyTips: [
    '*Render the bacon first:* cook it slowly over medium-low heat so the fat melts out before the bacon crisps.',
    '*Temper the eggs:* whisk a ladle of hot pasta water into the eggs before tossing so they turn silky, not scrambled.',
    'Save a full mug of pasta water before draining; you will almost always need more than you think.',
  ],
  substitutions: [
    { ingredient: 'bacon', swap: '4 ounces diced pancetta', effect: 'Cleaner pork flavour with less smoke.' },
    { ingredient: 'pecorino romano', swap: 'parmigiano reggiano', effect: 'Milder and nuttier, slightly less salty.' },
  ],
  variations: [
    'Carbonara alla zucca: fold roasted squash purée into the egg mixture for a sweet, autumnal version.',
    'Miso butter: swap half the cheese for white miso and finish with butter for an umami-heavy twist.',
    'Add a handful of frozen peas in the last minute of cooking for colour and sweetness.',
  ],
  troubleshooting: [
    { problem: 'Sauce scrambled', fix: 'The pan was too hot. Toss off the heat and loosen with pasta water.' },
    { problem: 'Sauce too thin', fix: 'Keep tossing over very low heat for 30 seconds, or add more grated cheese.' },
  ],
  makeAhead: 'Crisp the bacon and grate the cheese up to a day ahead; keep both refrigerated.',
  storage: 'Best eaten immediately. Leftovers keep 1 day in the fridge; reheat gently with a splash of water.',
  serving: ['A sharp green salad with lemon dressing', 'A glass of crisp Frascati or Verdicchio'],
  background: 'Carbonara is a Roman dish that appeared after the Second World War. Its name may come from carbonari, the charcoal workers, or from the coarse black pepper that flecks the finished pasta.',
  generatedAt: '2026-12-01T12:00:00Z',
}

test.describe('@chefnotes', () => {
  test.use({ recipeSet: 'realistic', loggedIn: true, deviceScaleFactor: 2 })

  for (const theme of ['light', 'dark'] as const) {
    test(`chefnotes macbook ${theme}`, async ({ page, recipes }) => {
      await page.route('**/uploads/**', (r) => r.fulfill({ status: 404 }))
      await page.route('**/api/recipes/r1', (r) =>
        r.fulfill({ contentType: 'application/json', body: JSON.stringify({ recipe: { ...recipes[0], ingredients: [{ category: 'Main', items: ['200 g spaghetti', '2 eggs'] }], instructions: ['Cook the pasta.'], aiEnhancedNotes: JSON.stringify(NOTES) } }) }))
      await page.setViewportSize({ width: 1512, height: 982 })
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
      await page.goto('/recipe/r1')
      await page.waitForLoadState('networkidle')
      await page.getByRole('button', { name: 'Expand all' }).click()
      await page.waitForTimeout(300)
      const block = page.getByText('Key tips', { exact: true }).locator('xpath=ancestor::div[contains(@class,"max-w-[65ch]")][1]/..')
      await block.scrollIntoViewIfNeeded()
      await block.screenshot({ path: `e2e/__screens__/${outDir}/chefnotes-macbook-${theme}.png` })
    })
  }
})
