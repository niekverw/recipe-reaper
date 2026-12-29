import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { library, getSavedRecipe, syncLibrary, LIBRARY_LIMIT, SYNC_INTERVAL_MS } from '../library'
import { recent } from '../recent'
import { ensureOwner, wipeAll, dbGet, dbSet, libraryKey, type LibraryRecord } from '../db'
import { apiService, type Recipe } from '../../services/api'
import { NetworkError } from '../errors'

const mk = (n: number, extra: Partial<Recipe> = {}): Recipe => ({
  id: `r${n}`, name: `Recipe ${n}`, description: '', prepTimeMinutes: 1, servings: 1,
  ingredients: [], instructions: [], visibility: 'household', createdAt: '', updatedAt: '2025-01-01T00:00:00Z',
  image: `/uploads/${n}.jpg`, ...extra,
})

const deleted: string[] = []
const paths = () => deleted.map(u => new URL(u, 'http://x').pathname)
const page = (...recipes: Recipe[]) => vi.spyOn(apiService, 'getRecipesPage').mockResolvedValue({ recipes, total: recipes.length })
const ids = async (user = 'u1') => (await library.list(user)).map(r => r.id)

beforeEach(async () => {
  vi.restoreAllMocks()
  deleted.length = 0
  vi.stubGlobal('caches', {
    open: async () => ({ delete: async (u: string) => { deleted.push(u); return true } }),
    delete: async () => true,
  })
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  await wipeAll()
  await ensureOwner({ id: 'u1', householdId: 'h1' })
  vi.spyOn(apiService, 'getAuthStatus').mockResolvedValue({ authenticated: true, user: { id: 'u1' } })
})

const deferredPage = () => {
  let resolve!: (...recipes: Recipe[]) => void
  const promise = new Promise<{ recipes: Recipe[]; total: number }>(r => {
    resolve = (...recipes) => r({ recipes, total: recipes.length })
  })
  return { promise, resolve }
}

describe('offline library', () => {
  it('fetches the newest household recipes in one request', async () => {
    const get = page(mk(1), mk(2))
    await syncLibrary('u1')
    expect(get.mock.calls).toEqual([[{ scope: 'my', sortBy: 'recent', limit: LIBRARY_LIMIT }]])
    expect(LIBRARY_LIMIT).toBe(50)
    expect(await ids()).toEqual(['r1', 'r2'])
  })

  it('syncs again only after the interval or when forced', async () => {
    const get = page(mk(1))
    await syncLibrary('u1')
    await syncLibrary('u1')
    expect(get).toHaveBeenCalledTimes(1)
    await syncLibrary('u1', { force: true })
    expect(get).toHaveBeenCalledTimes(2)
    const record = (await dbGet<LibraryRecord>(libraryKey('u1')))!
    await dbSet(libraryKey('u1'), { ...record, syncedAt: Date.now() - SYNC_INTERVAL_MS })
    await syncLibrary('u1')
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('replaces the set on success, keeps it on failure', async () => {
    page(mk(1), mk(2))
    await syncLibrary('u1')
    vi.spyOn(apiService, 'getRecipesPage').mockRejectedValue(new NetworkError())
    await syncLibrary('u1', { force: true })
    expect(await ids()).toEqual(['r1', 'r2'])
    page(mk(2))
    await syncLibrary('u1', { force: true })
    expect(await ids()).toEqual(['r2'])
    expect(paths()).toContain('/uploads/1.jpg')
    expect(paths()).not.toContain('/uploads/2.jpg')
  })

  it('keeps images the other set still needs', async () => {
    page(mk(1), mk(2))
    await syncLibrary('u1')
    await recent.touch('u1', mk(1))
    await library.remove('u1', 'r1')
    expect(paths()).not.toContain('/uploads/1.jpg')
    await recent.touch('u1', mk(2))
    await recent.remove('u1', 'r2')
    expect(paths()).not.toContain('/uploads/2.jpg')
    await library.remove('u1', 'r2')
    expect(paths()).toContain('/uploads/2.jpg')
  })

  it('is dropped with the household and by wipeAll', async () => {
    page(mk(1))
    await syncLibrary('u1')
    await ensureOwner({ id: 'u1', householdId: 'h2' })
    expect(await ids()).toEqual([])
    await library.clear('u1')
    expect(await dbGet(libraryKey('u1'))).toBeUndefined()
    await syncLibrary('u1', { force: true })
    await wipeAll()
    expect(await dbGet(libraryKey('u1'))).toBeUndefined()
  })

  it('writes nothing when wiped while reading the old set', async () => {
    page(mk(1))
    const { exclusive } = await import('../recent')
    let open!: () => void
    void exclusive(() => new Promise<void>(r => { open = r })) // the write waits behind this
    const sync = syncLibrary('u1')
    await new Promise(r => setTimeout(r, 20))
    const wiped = vi.spyOn(IDBObjectStore.prototype, 'get')
    wiped.mockImplementationOnce(function (this: IDBObjectStore, key) {
      wiped.mockRestore()
      const request = this.get(key)
      void wipeAll()
      return request
    })
    open()
    await sync
    expect(await dbGet(libraryKey('u1'))).toBeUndefined()
  })

  it('syncs again when the household changed while a run was going', async () => {
    const old = deferredPage()
    const get = vi.spyOn(apiService, 'getRecipesPage').mockReturnValueOnce(old.promise)
      .mockResolvedValue({ recipes: [mk(2)], total: 1 })
    const first = syncLibrary('u1')
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    await ensureOwner({ id: 'u1', householdId: 'h2' })
    await library.clear('u1')
    const second = syncLibrary('u1')
    old.resolve(mk(1))
    await Promise.all([first, second])
    expect(await ids()).toEqual(['r2'])
  })

  it('drops the answer when the server no longer knows the user (public recipes)', async () => {
    page(mk(1))
    await syncLibrary('u1')
    page(mk(9))
    vi.spyOn(apiService, 'getAuthStatus').mockResolvedValue({ authenticated: false })
    await syncLibrary('u1', { force: true })
    expect(await ids()).toEqual(['r1'])
  })

  it('aborts running image downloads on wipe', async () => {
    vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined, delete: async () => true }), delete: async () => true })
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller: {} } })
    const signals: AbortSignal[] = []
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_, reject) => {
      signals.push(init.signal!)
      init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })))
    page(mk(1))
    const sync = syncLibrary('u1')
    await vi.waitFor(() => expect(signals).toHaveLength(1))
    await wipeAll()
    await sync
    expect(signals[0].aborted).toBe(true)
    Reflect.deleteProperty(navigator, 'serviceWorker')
    vi.unstubAllGlobals()
  })

  it('does nothing with data saver on', async () => {
    const get = page(mk(1))
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })
    await syncLibrary('u1')
    expect(get).not.toHaveBeenCalled()
    Object.defineProperty(navigator, 'connection', { configurable: true, value: undefined })
  })

  it('a list copy never drops what the opened copy had', async () => {
    await recent.touch('u1', mk(1, { commentCount: 3, name: 'Opened', updatedAt: '2025-02-01T00:00:00Z' }))
    page(mk(1, { name: 'Older' }))
    await syncLibrary('u1')
    expect((await getSavedRecipe('u1', 'r1'))?.recipe.name).toBe('Opened')
    page(mk(1, { name: 'Newer', updatedAt: '2025-03-01T00:00:00Z' }))
    await syncLibrary('u1', { force: true })
    expect((await getSavedRecipe('u1', 'r1'))?.recipe).toMatchObject({ name: 'Newer', commentCount: 3 })
  })

  it('a never-opened recipe uses the medium image as the large one', async () => {
    const size = (name: string) => ({ url: `/uploads/${name}.jpg`, width: 1 })
    page(mk(1, { imageSizes: { small: size('s'), medium: size('m'), large: size('l') } }))
    await syncLibrary('u1')
    expect((await getSavedRecipe('u1', 'r1'))?.recipe.imageSizes?.large.url).toBe('/uploads/m.jpg')
  })
})
