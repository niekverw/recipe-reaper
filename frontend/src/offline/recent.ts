/**
 * Recently viewed recipes, persisted per user so they can be opened offline.
 * MRU list capped at MAX_RECENT; images are warmed into the service worker's
 * 'recipe-images' cache and removed again when their recipe is evicted.
 *
 * The user id is passed in by callers (from useAuth) rather than read from the
 * owner record, so there is no race with ensureOwner on a fresh login.
 */
import { apiService, type Recipe } from '../services/api'
import { dbGet, dbSet, recentKey, type RecentRecord } from './db'

export const MAX_RECENT = 30
const IMAGE_CACHE = 'recipe-images'

export interface CachedRecipe {
  recipe: Recipe
  savedAt: number
}

type Record_ = RecentRecord<Recipe>

// Serialise read-modify-write cycles so concurrent touches don't lose updates.
let queue: Promise<unknown> = Promise.resolve()
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn)
  queue = run.catch(() => undefined)
  return run
}

async function load(userId: string): Promise<Record_> {
  const rec = await dbGet<Record_>(recentKey(userId))
  return rec && Array.isArray(rec.ids) && rec.recipes ? rec : { ids: [], recipes: {} }
}

/** Resolve to the URL the <img> requests; only /uploads/ is handled by the SW cache. */
function resolveUpload(path: string): string | null {
  try {
    const url = apiService.constructImageUrl(path)
    return new URL(url, location.href).pathname.startsWith('/uploads/') ? url : null
  } catch { return null }
}

/** All cacheable image URLs for a recipe (every size, webp + jpeg). */
export function imageUrlsFor(recipe: Recipe): string[] {
  const urls = new Set<string>()
  if (recipe.image) urls.add(recipe.image)
  const s = recipe.imageSizes
  if (s) {
    for (const size of [s.small, s.medium, s.large]) {
      if (size?.url) urls.add(size.url)
      if (size?.webp) urls.add(size.webp)
    }
  }
  return [...urls].map(resolveUpload).filter((u): u is string => !!u)
}

/** The images the detail/list views actually request: webp srcset candidates + medium jpeg. */
function prefetchUrlsFor(recipe: Recipe): string[] {
  const urls = new Set<string>()
  const s = recipe.imageSizes
  if (s) {
    for (const size of [s.small, s.medium, s.large]) if (size?.webp) urls.add(size.webp)
    if (s.medium?.url) urls.add(s.medium.url)
    else if (s.small?.url) urls.add(s.small.url)
  } else if (recipe.image) {
    urls.add(recipe.image)
  }
  return [...urls].map(resolveUpload).filter((u): u is string => !!u)
}

async function deleteFromImageCache(urls: string[]): Promise<void> {
  if (typeof caches === 'undefined' || urls.length === 0) return
  try {
    const cache = await caches.open(IMAGE_CACHE)
    await Promise.all(urls.map(u => cache.delete(u)))
  } catch { /* ignore */ }
}

/** Fire-and-forget: ask the SW (CacheFirst on /uploads) to cache the images. */
export function prefetchImages(recipe: Recipe): void {
  if (typeof caches === 'undefined' || typeof fetch === 'undefined') return
  if (typeof navigator !== 'undefined' && !('serviceWorker' in navigator)) return
  for (const url of prefetchUrlsFor(recipe)) {
    try { void fetch(url).catch(() => undefined) } catch { /* ignore */ }
  }
}

export const recent = {
  /** Record a view: moves to the front, stores a full copy, evicts beyond MAX_RECENT. */
  touch(userId: string, recipe: Recipe): Promise<void> {
    return exclusive(async () => {
      const rec = await load(userId)
      const previous = rec.recipes[recipe.id]?.recipe
      rec.ids = [recipe.id, ...rec.ids.filter(i => i !== recipe.id)]
      rec.recipes[recipe.id] = { recipe, savedAt: Date.now() }
      const evicted = rec.ids.splice(MAX_RECENT)
      const stale: string[] = []
      for (const id of evicted) {
        if (rec.recipes[id]) stale.push(...imageUrlsFor(rec.recipes[id].recipe))
        delete rec.recipes[id]
      }
      // An updated recipe may have replaced its image; drop the old files.
      if (previous) {
        const keep = new Set(imageUrlsFor(recipe))
        stale.push(...imageUrlsFor(previous).filter(u => !keep.has(u)))
      }
      await dbSet(recentKey(userId), rec)
      await deleteFromImageCache(stale)
      prefetchImages(recipe)
    })
  },

  async get(userId: string, id: string): Promise<CachedRecipe | undefined> {
    return (await load(userId)).recipes[id]
  },

  /** Most recently viewed first. */
  async list(userId: string): Promise<CachedRecipe[]> {
    const rec = await load(userId)
    return rec.ids.map(id => rec.recipes[id]).filter(Boolean)
  },

  remove(userId: string, id: string): Promise<void> {
    return exclusive(async () => {
      const rec = await load(userId)
      const entry = rec.recipes[id]
      if (!entry && !rec.ids.includes(id)) return
      rec.ids = rec.ids.filter(i => i !== id)
      delete rec.recipes[id]
      await dbSet(recentKey(userId), rec)
      if (entry) await deleteFromImageCache(imageUrlsFor(entry.recipe))
    })
  },
}
