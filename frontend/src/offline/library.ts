/**
 * Offline library: the household's newest recipes, kept on the device in addition to the recently
 * viewed ones (recent.ts). Replaced as a whole on each successful sync; the two sets share the image
 * cache, so an image is only deleted when neither uses it.
 */
import { useEffect } from 'react'
import { apiService, type Recipe } from '../services/api'
import { dbDel, dbGet, dbSet, getOwner, libraryKey, onWipe, type LibraryRecord } from './db'
import { deleteUnusedImages, exclusive, imageUrlsFor, IMAGE_CACHE, recent, resolveUpload } from './recent'
import { requestPersistentStorage } from './persist'
import { onRecipeChange } from './recipeEvents'

export const LIBRARY_LIMIT = 50
export const SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000
/** Same as maxAgeSeconds of the recipe-images cache in vite.config.ts */
const IMAGE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const PARALLEL_IMAGES = 4
const CHANGE_DELAY_MS = 3_000

let generation = 0 // bumped on wipe so a running sync doesn't write data back
let downloads = new AbortController()

/** Stop a running sync: it writes nothing more and its image downloads are cancelled. */
function invalidate() {
  generation++
  downloads.abort()
  downloads = new AbortController()
}
onWipe(invalidate)

async function load(userId: string): Promise<LibraryRecord<Recipe> | undefined> {
  const record = await dbGet<LibraryRecord<Recipe>>(libraryKey(userId))
  const owner = await getOwner()
  if (!record || !Array.isArray(record.recipes) || owner?.userId !== userId) return undefined
  return record.householdId === (owner.householdId ?? null) ? record : undefined
}

export const library = {
  /** Newest first; empty when the set belongs to another household. */
  async list(userId: string): Promise<Recipe[]> {
    return (await load(userId))?.recipes ?? []
  },

  /** Household changed: forget the old household's recipes. */
  clear(userId: string): Promise<void> {
    invalidate()
    return exclusive(async () => {
      const old = (await dbGet<LibraryRecord<Recipe>>(libraryKey(userId)))?.recipes ?? []
      await dbDel(libraryKey(userId))
      await deleteUnusedImages(userId, old.flatMap(imageUrlsFor))
    })
  },

  remove(userId: string, id: string): Promise<void> {
    return exclusive(async () => {
      const record = await dbGet<LibraryRecord<Recipe>>(libraryKey(userId))
      const gone = record?.recipes.find(r => r.id === id)
      if (!record || !gone) return
      await dbSet(libraryKey(userId), { ...record, recipes: record.recipes.filter(r => r.id !== id) })
      await deleteUnusedImages(userId, imageUrlsFor(gone))
    })
  },
}

export interface SavedRecipe {
  recipe: Recipe
  savedAt: number
}

/** Only small and medium images are saved for library recipes. */
function withSavedImages(recipe: Recipe): Recipe {
  const sizes = recipe.imageSizes
  return sizes ? { ...recipe, imageSizes: { ...sizes, large: sizes.medium } } : recipe
}

/** Everything readable on this device: the library plus the recently opened recipes, each once. */
export async function getSavedRecipes(userId: string): Promise<Recipe[]> {
  const [viewed, listed] = await Promise.all([recent.list(userId), library.list(userId)])
  const byId = new Map(viewed.map(({ recipe }) => [recipe.id, recipe]))
  for (const recipe of listed) {
    const opened = byId.get(recipe.id)
    if (!opened) byId.set(recipe.id, withSavedImages(recipe))
    else if (Date.parse(recipe.updatedAt) > Date.parse(opened.updatedAt)) byId.set(recipe.id, { ...opened, ...withSavedImages(recipe) })
  }
  return [...byId.values()]
}

/**
 * The best copy of a recipe on this device. The opened (detail) copy is the fuller one; a newer list
 * copy updates its fields without dropping the detail-only ones.
 */
export async function getSavedRecipe(userId: string, id: string): Promise<SavedRecipe | undefined> {
  const viewed = await recent.get(userId, id)
  const record = await load(userId)
  const listed = record?.recipes.find(r => r.id === id)
  if (listed && record) {
    if (!viewed) {
      return { recipe: withSavedImages(listed), savedAt: record.syncedAt }
    }
    if (Date.parse(listed.updatedAt) > Date.parse(viewed.recipe.updatedAt)) {
      return { recipe: { ...viewed.recipe, ...listed }, savedAt: record.syncedAt }
    }
  }
  return viewed
}

/** Small and medium, webp preferred: what the list and a phone's detail view request. */
function libraryImageUrls(recipe: Recipe): string[] {
  const sizes = recipe.imageSizes
  const paths = sizes
    ? [sizes.small, sizes.medium].map(s => s?.webp ?? s?.url)
    : [recipe.image]
  return paths.map(p => (p ? resolveUpload(p) : null)).filter((u): u is string => !!u)
}

async function prefetch(recipes: Recipe[], gen: number): Promise<void> {
  // Without a controlling service worker a fetch would cache nothing
  if (gen !== generation || typeof caches === 'undefined' || !navigator.serviceWorker?.controller) return
  const { signal } = downloads
  const cache = await caches.open(IMAGE_CACHE)
  const queue = [...new Set(recipes.flatMap(libraryImageUrls))]
  const worker = async () => {
    for (let url = queue.shift(); url && gen === generation; url = queue.shift()) {
      try {
        const hit = await cache.match(url)
        const date = Date.parse(hit?.headers.get('date') ?? '')
        const expired = !!hit && Date.now() - date > IMAGE_MAX_AGE_MS
        if (hit && !expired) continue
        const response = await fetch(url, { signal, ...(expired ? { cache: 'reload' as const } : {}) })
        await response.blob()
      } catch { /* next sync */ }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL_IMAGES }, worker))
}

const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true

let running: Promise<void> | null = null
let runningGeneration = 0

async function runSync(userId: string, force: boolean): Promise<void> {
  const gen = generation
  const owner = await getOwner()
  if (!owner || owner.userId !== userId || owner.sessionExpired) return
  let record = await load(userId)
  if (force || !record || Date.now() - record.syncedAt >= SYNC_INTERVAL_MS) {
    const { recipes } = await apiService.getRecipesPage({ scope: 'my', sortBy: 'recent', limit: LIBRARY_LIMIT })
    if (!Array.isArray(recipes)) return
    // Signed out, scope=my answers 200 with PUBLIC recipes: keep them only if the server still knows us
    const status = await apiService.getAuthStatus()
    if (!status.authenticated || status.user?.id !== userId) return
    record = { householdId: owner.householdId ?? null, syncedAt: Date.now(), recipes }
    const next = record
    await exclusive(async () => {
      const old = (await dbGet<LibraryRecord<Recipe>>(libraryKey(userId)))?.recipes ?? []
      if (gen !== generation) return // checked last: nothing may be written after wipeAll
      await dbSet(libraryKey(userId), next)
      await deleteUnusedImages(userId, old.flatMap(imageUrlsFor))
    })
    if (gen !== generation) return
    requestPersistentStorage()
  }
  // Every time: fills gaps left by a first visit without service worker, a lost connection or expiry
  await prefetch(record.recipes, gen)
}

/** Refresh the library (when older than SYNC_INTERVAL_MS, or `force`) and its images. Never throws. */
export function syncLibrary(userId: string, { force = false } = {}): Promise<void> {
  if (!navigator.onLine || saveData()) return Promise.resolve()
  if (running) {
    // A run from before a wipe or household change writes nothing: joining it would skip this sync
    const rerun = force || runningGeneration !== generation
    return rerun ? running.then(() => syncLibrary(userId, { force })) : running
  }
  runningGeneration = generation
  running = runSync(userId, force)
    .catch(e => console.warn('offline library sync failed', e))
    .finally(() => { running = null })
  return running
}

const whenIdle = (fn: () => void) => {
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback
  if (idle) idle(fn)
  else setTimeout(fn, 2000)
}

/** Keeps the library fresh while `userId` is signed in. */
export function useLibrarySync(userId: string | undefined, householdId: string | null) {
  useEffect(() => {
    if (!userId) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const sync = () => whenIdle(() => { if (active) void syncLibrary(userId) })
    const onVisible = () => { if (document.visibilityState === 'visible') sync() }
    const off = onRecipeChange(({ deletedId }) => {
      if (deletedId) {
        void recent.remove(userId, deletedId)
        void library.remove(userId, deletedId)
      }
      clearTimeout(timer)
      timer = setTimeout(() => void syncLibrary(userId, { force: true }), CHANGE_DELAY_MS)
    })
    sync()
    window.addEventListener('online', sync)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      clearTimeout(timer)
      off()
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, householdId])
}
