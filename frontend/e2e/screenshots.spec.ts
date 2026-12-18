import { test } from './fixtures'

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to capture screenshots')

const pages = [
  ['home', '/'],
  ['about', '/about'],
  ['login', '/login'],
  ['add-recipe', '/add-recipe'],
] as const

test.describe('@screens', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const [name, path] of pages) {
      test(`${name} ${theme}`, async ({ page }, info) => {
        await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        await page.screenshot({
          path: `e2e/__screens__/${info.project.name}/${name}-${theme}.png`,
          fullPage: true,
        })
      })
    }
  }
})

const sizes = [
  [1512, 982],
  [1440, 900],
  [1280, 800],
  [390, 844],
] as const

test.describe('@screens recipe cards', () => {
  test.use({ recipeSet: 'realistic', deviceScaleFactor: 2 })
  // Viewports are set explicitly; run once on the desktop project
  test.skip(({ isMobile }) => isMobile, 'viewport driven')

  const outDir = process.env.SCREENS_DIR ?? 'macbook'
  for (const theme of ['light', 'dark'] as const) {
    for (const [w, h] of sizes) {
      for (const view of ['grid', 'list'] as const) {
        test(`cards ${view} ${w} ${theme}`, async ({ page, browserName }) => {
          await page.setViewportSize({ width: w, height: h })
          await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
          await page.goto('/')
          await page.waitForLoadState('networkidle')
          if (view === 'list') await page.getByRole('button', { name: 'List view' }).click()
          await page.waitForTimeout(200)
          await page.screenshot({
            path: `e2e/__screens__/${outDir}/${browserName}-${view}-${w}x${h}-${theme}.png`,
            clip: { x: 0, y: 0, width: w, height: Math.min(h * 2, 1800) },
            fullPage: true,
          })
        })
      }
    }
  }
})
