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
