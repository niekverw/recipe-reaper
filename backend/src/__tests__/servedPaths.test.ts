import { readdirSync } from 'fs'
import { join } from 'path'
import { isServedPath } from '../utils/servedPaths'

describe('isServedPath', () => {
  it('allows everything the service worker needs to install', () => {
    const publicFiles = readdirSync(join(__dirname, '../../../frontend/public'))
      .filter(file => /\.(js|css|html|ico|png|svg|jpg|jpeg|webp|woff2)$/.test(file)) // globPatterns in vite.config.ts
      .filter(file => !['icon-black.svg', 'icon-white.svg'].includes(file)) // globIgnores
    expect(publicFiles.length).toBeGreaterThan(5)
    const needed = ['index.html', 'sw.js', 'workbox-835c8c05.js', 'manifest.webmanifest', 'assets/index-abc.js', ...publicFiles]
    expect(needed.filter(file => !isServedPath(`/${file}`))).toEqual([])
  })

  it('allows app pages', () => {
    for (const path of ['/', '/shopping-list', '/recipe/123/edit', '/social/friends/1', '/about']) {
      expect(isServedPath(path)).toBe(true)
    }
  })

  it('blocks everything else', () => {
    for (const path of ['/.env', '/wp-login.php', '/workbox-', '/workbox-a/../../.env', '/workbox-x.js.map', '/sw.js/x']) {
      expect(isServedPath(path)).toBe(false)
    }
  })
})
