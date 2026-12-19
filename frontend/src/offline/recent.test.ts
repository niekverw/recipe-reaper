import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { recent, MAX_RECENT } from './recent'
import { wipeAll, ensureOwner } from './db'
import type { Recipe } from '../services/api'

const mk = (n: number, extra: Partial<Recipe> = {}): Recipe => ({
  id: `r${n}`, name: `Recipe ${n}`, description: '', prepTimeMinutes: 1, servings: 1,
  ingredients: [], instructions: [], visibility: 'household', createdAt: '', updatedAt: '',
  image: `/uploads/${n}.jpg`, ...extra,
})

const deleted: string[] = []
const paths = () => deleted.map(u => new URL(u, 'http://x').pathname)
beforeEach(async () => {
  deleted.length = 0
  vi.stubGlobal('caches', {
    open: async () => ({ delete: async (u: string) => { deleted.push(u); return true } }),
    delete: async () => true,
  })
  await wipeAll()
})

describe('recent recipes', () => {
  it('keeps most recently viewed first and de-duplicates', async () => {
    await recent.touch('u1', mk(1))
    await recent.touch('u1', mk(2))
    await recent.touch('u1', mk(1))
    expect((await recent.list('u1')).map(e => e.recipe.id)).toEqual(['r1', 'r2'])
    expect((await recent.get('u1', 'r2'))?.recipe.name).toBe('Recipe 2')
  })

  it(`caps at ${MAX_RECENT} and deletes evicted images from the cache`, async () => {
    for (let i = 1; i <= MAX_RECENT + 2; i++) await recent.touch('u1', mk(i))
    const list = await recent.list('u1')
    expect(list).toHaveLength(MAX_RECENT)
    expect(list[0].recipe.id).toBe(`r${MAX_RECENT + 2}`)
    expect(await recent.get('u1', 'r1')).toBeUndefined()
    expect(await recent.get('u1', 'r2')).toBeUndefined()
    expect(paths()).toEqual(expect.arrayContaining(['/uploads/1.jpg', '/uploads/2.jpg']))
    expect(paths()).not.toContain('/uploads/3.jpg')
  })

  it('isolates users', async () => {
    await recent.touch('u1', mk(1))
    expect(await recent.list('u2')).toEqual([])
    expect(await recent.get('u2', 'r1')).toBeUndefined()
  })

  it('remove drops the entry and its images', async () => {
    await recent.touch('u1', mk(1))
    await recent.remove('u1', 'r1')
    expect(await recent.list('u1')).toEqual([])
    expect(paths()).toContain('/uploads/1.jpg')
  })

  it('concurrent touches do not lose updates', async () => {
    await Promise.all([1, 2, 3, 4, 5].map(n => recent.touch('u1', mk(n))))
    expect(await recent.list('u1')).toHaveLength(5)
  })

  it('is wiped when a different user signs in', async () => {
    await ensureOwner({ id: 'u1' })
    await recent.touch('u1', mk(1))
    await ensureOwner({ id: 'u2' })
    expect(await recent.list('u1')).toEqual([])
  })
})
