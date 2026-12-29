/**
 * Offline persistence (IndexedDB via idb-keyval), scoped per user.
 *
 * Keys:
 *   owner                          -> OwnerRecord        (who the stored data belongs to)
 *   sl:{userId}:{householdId|none} -> ShoppingListRecord (snapshot + outbox)
 *   recent:{userId}                -> RecentRecord       (owned by recent.ts)
 *   library:{userId}               -> LibraryRecord      (owned by library.ts)
 */
import { createStore, get, set, del, clear, keys, type UseStore } from 'idb-keyval'
import type { ShoppingListItem } from '../services/api'

export interface OwnerRecord {
  userId: string
  householdId: string | null
  email?: string | null
  username?: string
  displayName?: string
  /** Server said the session ended (not an explicit logout) while unsynced ops were kept; never rebuild a session from it. */
  sessionExpired?: boolean
}

export type OutboxOpType = 'add' | 'toggle' | 'delete'

export interface OutboxOp {
  opId: string
  seq: number
  type: OutboxOpType
  itemId: string
  payload: Record<string, unknown>
  createdAt: number
  attempts: number
  error?: string
  /** Held ops (e.g. Clear-all awaiting Undo) are shown optimistically but not sent. */
  held?: boolean
}

export interface ShoppingListRecord {
  items: ShoppingListItem[] | null
  savedAt: number | null
  ops: OutboxOp[]
  failed: OutboxOp[]
}

export interface RecentRecord<R = unknown> {
  ids: string[]
  recipes: Record<string, { recipe: R; savedAt: number }>
}

export interface LibraryRecord<R = unknown> {
  /** Household the recipes were fetched in (null = none); a mismatch with the owner means the set is stale. */
  householdId: string | null
  syncedAt: number
  recipes: R[]
}

export const OWNER_KEY = 'owner'
export const shoppingListKey = (userId: string, householdId: string | null | undefined) =>
  `sl:${userId}:${householdId || 'none'}`
export const recentKey = (userId: string) => `recent:${userId}`
export const libraryKey = (userId: string) => `library:${userId}`

const IMAGE_CACHE = 'recipe-images'
/** localStorage keys that hold user data and must not survive a user switch / logout (pwa-api-calls: request URLs). */
const LEGACY_LOCAL_STORAGE_KEYS = ['recipe-draft:new', 'pwa-api-calls']

let store: UseStore | null = null
function getStore(): UseStore {
  if (!store) store = createStore('recipe-reaper', 'kv')
  return store
}

export async function dbGet<T>(key: string): Promise<T | undefined> {
  try { return await get<T>(key, getStore()) } catch (e) { console.warn('offline db get failed', e); return undefined }
}
export async function dbSet(key: string, value: unknown): Promise<void> {
  try { await set(key, value, getStore()) } catch (e) { console.warn('offline db set failed', e) }
}
export async function dbDel(key: string): Promise<void> {
  try { await del(key, getStore()) } catch (e) { console.warn('offline db delete failed', e) }
}
export async function dbKeys(): Promise<string[]> {
  try { return (await keys(getStore())).map(String) } catch { return [] }
}

export const getOwner = () => dbGet<OwnerRecord>(OWNER_KEY)

const wipeListeners = new Set<() => void>()
/** In-memory caches (outbox, recents) register here to drop their state when everything is wiped. */
export function onWipe(fn: () => void): () => void {
  wipeListeners.add(fn)
  return () => { wipeListeners.delete(fn) }
}

/** Remove every piece of persisted user data (IndexedDB, cached images, legacy localStorage). */
export async function wipeAll(): Promise<void> {
  wipeListeners.forEach(fn => { try { fn() } catch { /* ignore */ } })
  try { await clear(getStore()) } catch (e) { console.warn('offline db clear failed', e) }
  try { if (typeof caches !== 'undefined') await caches.delete(IMAGE_CACHE) } catch { /* ignore */ }
  try { LEGACY_LOCAL_STORAGE_KEYS.forEach(k => localStorage.removeItem(k)) } catch { /* ignore */ }
}

export interface EnsureOwnerResult {
  /** Stored data belonged to another user and was wiped. */
  wiped: boolean
  /** Same user, but the household changed. */
  householdChanged: boolean
  /** Previous household id (null = none); only set when householdChanged. */
  previousHouseholdId?: string | null
}

/** Make sure persisted data belongs to `user`; wipe it if it belongs to someone else. */
export async function ensureOwner(user: {
  id: string
  householdId?: string | null
  email?: string | null
  username?: string
  displayName?: string
}): Promise<EnsureOwnerResult> {
  const householdId = user.householdId ?? null
  const existing = await getOwner()
  let wiped = false
  if (existing && existing.userId !== user.id) {
    await wipeAll()
    wiped = true
  }
  const householdChanged = !wiped && !!existing && (existing.householdId ?? null) !== householdId
  await dbSet(OWNER_KEY, {
    userId: user.id,
    householdId,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
  } satisfies OwnerRecord)
  return {
    wiped,
    householdChanged,
    previousHouseholdId: householdChanged ? existing!.householdId ?? null : undefined,
  }
}

/**
 * The server reported `authenticated:false` without an explicit logout (session expired).
 * Drop the cached session so an offline start can't resurrect this user. Offline data is wiped,
 * unless the user has unsynced shopping-list ops: those are kept (still scoped to that user's
 * `sl:<userId>:*` key, and ensureOwner wipes them when a *different* user signs in) so they
 * aren't lost silently; the owner record stays but is flagged `sessionExpired`.
 */
export async function expireSession(): Promise<void> {
  const owner = await getOwner()
  if (!owner) return
  let unsynced = false
  for (const k of await dbKeys()) {
    if (!k.startsWith('sl:')) continue
    const rec = await dbGet<ShoppingListRecord>(k)
    if ((rec?.ops?.length ?? 0) + (rec?.failed?.length ?? 0) > 0) { unsynced = true; break }
  }
  if (unsynced) await dbSet(OWNER_KEY, { ...owner, sessionExpired: true } satisfies OwnerRecord)
  else await wipeAll()
}
