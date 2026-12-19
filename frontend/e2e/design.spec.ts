import { test } from './fixtures'

// Design review captures: SCREENSHOTS=1 SCREENS_DIR=design-before npx playwright test design --project=desktop-chromium
test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to capture screenshots')
test.skip(({ isMobile }) => isMobile, 'viewport driven')

const outDir = process.env.SCREENS_DIR ?? 'design'

// Warm placeholder photo so image/text contrast is judged realistically
const PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
<defs><radialGradient id="g" cx="40%" cy="40%" r="80%"><stop offset="0" stop-color="#e9c46a"/><stop offset=".5" stop-color="#c0703a"/><stop offset="1" stop-color="#4a2c1d"/></radialGradient></defs>
<rect width="800" height="600" fill="url(#g)"/><circle cx="420" cy="300" r="170" fill="#f4efe6" opacity=".85"/><circle cx="420" cy="300" r="120" fill="#8a9a5b" opacity=".8"/></svg>`

const DETAIL = {
  ingredients: [
    { category: 'For the lamb', items: ['2 kg bone-in lamb shoulder', '6 cloves garlic, sliced', '3 sprigs rosemary', '8 anchovy fillets', '50 g unsalted butter, softened', '1 tbsp flaky sea salt'] },
    { category: 'To serve', items: ['500 g baby potatoes', '200 ml red wine', '1 lemon, zested'] },
  ],
  instructions: [
    'Heat the oven to 160°C. Mash the anchovies, garlic and rosemary into the butter with a fork until you have a rough paste.',
    'Score the lamb all over with a sharp knife, then rub the butter deep into the cuts. Season generously with salt.',
    'Roast for 4 hours, basting every hour, until the meat pulls away easily from the bone.',
    'Rest for 20 minutes under foil while you deglaze the tin with the red wine to make a quick sauce.',
  ],
  sourceUrl: 'https://www.example.com/recipes/slow-roast-lamb',
}

const SHOPPING = [
  ['Lamb shoulder', 'MEAT_SEAFOOD', '2', 'kg', false],
  ['Garlic', 'PRODUCE', '6', 'cloves', false],
  ['Rosemary', 'PRODUCE', '3', 'sprigs', true],
  ['Baby potatoes', 'PRODUCE', '500', 'g', false],
  ['Unsalted butter', 'DAIRY_EGGS', '50', 'g', false],
  ['Anchovy fillets', 'CANNED_JARRED', '8', '', false],
  ['Red wine', 'BEVERAGES', '200', 'ml', false],
].map(([ingredient, category, quantity, unit, done], i) => ({
  id: `s${i}`, userId: 'me', ingredient, category, quantity, unit, isCompleted: done,
  recipeId: 'r1', recipeName: 'Slow-Roasted Lamb Shoulder',
  createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z',
}))

const sizes = { macbook: [1512, 982], mobile: [390, 844] } as const
const pages = [
  ['grid', '/'],
  ['detail', '/recipe/r1'],
  ['form', '/add-recipe'],
  ['shopping', '/shopping-list'],
  ['settings', '/settings'],
  ['login', '/login'],
] as const

test.describe('@design', () => {
  test.use({ recipeSet: 'realistic', loggedIn: true, deviceScaleFactor: 2 })

  for (const theme of ['light', 'dark'] as const) {
    for (const [size, [w, h]] of Object.entries(sizes)) {
      for (const [name, path] of pages) {
        test(`${name} ${size} ${theme}`, async ({ page, recipes }) => {
          await page.route('**/uploads/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: PHOTO }))
          await page.route('**/api/recipes/r1', (r) =>
            r.fulfill({ contentType: 'application/json', body: JSON.stringify({ recipe: { ...recipes[0], ...DETAIL } }) }))
          await page.route('**/api/shopping-list', (r) =>
            r.fulfill({ contentType: 'application/json', body: JSON.stringify(SHOPPING) }))
          await page.setViewportSize({ width: w, height: h })
          await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
          await page.goto(path)
          await page.waitForLoadState('networkidle')
          await page.waitForTimeout(300)
          await page.screenshot({
            path: `e2e/__screens__/${outDir}/${name}-${size}-${theme}.png`,
            clip: { x: 0, y: 0, width: w, height: Math.min(h * 2, 1800) },
            fullPage: true,
          })
        })
      }
    }
  }
})
