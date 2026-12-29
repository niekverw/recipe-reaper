/**
 * Shopping list store: server snapshot (persisted) + pending outbox ops => what the UI shows.
 *   display = applyOps(snapshot, ops)
 */
import { useSyncExternalStore } from 'react'
import { apiService, type ShoppingListItem } from '../services/api'
import { isNetworkError } from './errors'
import * as outbox from './outbox'
import { requestPersistentStorage } from './persist'
import { scaleIngredient } from '../utils/scaleIngredient'
import type { OutboxOp } from './db'

/** Pure: overlay pending ops (in seq order) on a server snapshot. */
export function applyOps(snapshot: ShoppingListItem[], ops: OutboxOp[]): ShoppingListItem[] {
  let items = snapshot
  for (const op of [...ops].sort((a, b) => a.seq - b.seq)) {
    if (op.type === 'add') {
      const ingredients = (op.payload.ingredients as string[] | undefined) ?? []
      const created = ingredients
        .map((text, i): ShoppingListItem => ({
          id: ingredients.length === 1 ? op.itemId : `${op.itemId}:${i}`,
          userId: '',
          ingredient: scaleIngredient(text, (op.payload.scale as number | undefined) ?? 1),
          recipeId: op.payload.recipeId as string | undefined,
          recipeName: op.payload.recipeName as string | undefined,
          isCompleted: false,
          createdAt: new Date(op.createdAt).toISOString(),
          updatedAt: new Date(op.createdAt).toISOString(),
        }))
        .filter(n => !items.some(i => i.id === n.id))
      if (created.length) items = [...created, ...items]
    } else if (op.type === 'toggle') {
      const isCompleted = !!op.payload.isCompleted
      items = items.map(i => (i.id === op.itemId ? { ...i, isCompleted } : i))
    } else {
      items = items.filter(i => i.id !== op.itemId)
    }
  }
  return items
}

/** Ids of items that have unsynced changes. */
export function pendingItemIds(ops: OutboxOp[]): Set<string> {
  const ids = new Set<string>()
  for (const op of ops) {
    ids.add(op.itemId)
    if (op.type === 'add') {
      const n = ((op.payload.ingredients as string[] | undefined) ?? []).length
      if (n > 1) for (let i = 0; i < n; i++) ids.add(`${op.itemId}:${i}`)
    }
  }
  return ids
}

export type LoadStatus = 'idle' | 'loading' | 'error'
let loadStatus: LoadStatus = 'idle'
let loadError: string | null = null
let viewVersion = 0
const viewListeners = new Set<() => void>()
function bump() { viewVersion++; viewListeners.forEach(l => l()) }

let refreshPromise: Promise<void> | null = null
let loadPromise: Promise<void> | null = null

/** Fetch the server list and persist it as the new snapshot (no draining; single-flight). */
function loadSnapshot(): Promise<void> {
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    loadStatus = 'loading'; loadError = null; bump()
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const epoch = outbox.getDrainEpoch()
        const items = await apiService.getShoppingList()
        if (epoch !== outbox.getDrainEpoch() && attempt < 2) continue // an op landed mid-fetch: GET may be stale
        outbox.setSnapshot(items)
        break
      }
      loadStatus = 'idle'
    } catch (err) {
      loadStatus = 'error'
      // offline: keep showing the persisted snapshot, no error screen
      loadError = isNetworkError(err) ? null : err instanceof Error ? err.message : 'Failed to load shopping list'
      if (isNetworkError(err)) loadStatus = 'idle'
      console.warn('Failed to refresh shopping list:', err)
    } finally {
      loadPromise = null
      bump()
    }
  })()
  return loadPromise
}

/** Fetch the server list and persist it as the new snapshot. Drains pending ops first when online. */
export function refresh(): Promise<void> {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    try {
      if (outbox.getPendingCount() > 0) await outbox.drain()
      await loadSnapshot()
    } finally {
      refreshPromise = null
    }
  })()
  return refreshPromise
}

// Must not go through refresh(): refresh() may itself be awaiting the drain that is calling us (deadlock).
outbox.setIdleHandler(() => loadSnapshot())

export async function activate(userId: string, householdId: string | null | undefined) {
  loadStatus = 'idle'; loadError = null
  await outbox.activate(userId, householdId)
  bump()
}

export function newClientId(): string { return crypto.randomUUID() }

export function addManualItem(text: string): string {
  const clientId = newClientId()
  outbox.enqueue({ type: 'add', itemId: clientId, payload: { ingredients: [text], clientId } })
  requestPersistentStorage()
  return clientId
}

/**
 * Queue a recipe's ingredients. One op per ingredient: the server only maps a client id to its row for
 * single-ingredient adds, so ticking or deleting a line before the sync still reaches the right row.
 */
export async function addRecipeItems(
  userId: string, householdId: string | null | undefined,
  recipe: { id: string; name: string }, ingredients: string[], scale: number,
): Promise<void> {
  await outbox.activate(userId, householdId)
  for (const text of ingredients) {
    const clientId = newClientId()
    outbox.enqueue({
      type: 'add', itemId: clientId,
      payload: { ingredients: [text], recipeId: recipe.id, recipeName: recipe.name, scale, clientId },
    })
  }
  await outbox.flushPersist()
  requestPersistentStorage()
}

export function toggleItem(id: string, isCompleted: boolean) {
  outbox.enqueue({ type: 'toggle', itemId: id, payload: { isCompleted } })
  requestPersistentStorage()
}

export function deleteItem(id: string) {
  outbox.enqueue({ type: 'delete', itemId: id })
}

export interface ClearHandle { undo: () => void; commit: () => void }

/** Clear-all = delete ops for the given (snapshotted) ids only, held until commit() so Undo can drop them. */
export function clearItems(ids: string[]): ClearHandle {
  const batch = outbox.enqueueHeld(ids.map(itemId => ({ type: 'delete' as const, itemId })))
  let done = false
  return {
    undo() { if (!done) { done = true; outbox.rollbackHeld(batch) } },
    commit() { if (!done) { done = true; outbox.releaseHeld(batch.heldIds) } },
  }
}

export interface ShoppingListView {
  ready: boolean
  /** null until a snapshot (server or persisted) exists */
  items: ShoppingListItem[] | null
  savedAt: number | null
  pendingIds: Set<string>
  pendingCount: number
  failed: OutboxOp[]
  paused: boolean
  loading: boolean
  error: string | null
}

let cached: { state: ReturnType<typeof outbox.getState>; version: number; view: ShoppingListView } | null = null

export function getView(): ShoppingListView {
  const s = outbox.getState()
  if (cached && cached.state === s && cached.version === viewVersion) return cached.view
  const view: ShoppingListView = {
    ready: s.ready,
    items: s.items ? applyOps(s.items, s.ops) : s.ops.length ? applyOps([], s.ops) : null,
    savedAt: s.savedAt,
    pendingIds: pendingItemIds(s.ops),
    pendingCount: s.ops.length,
    failed: s.failed,
    paused: s.paused,
    loading: loadStatus === 'loading',
    error: loadError,
  }
  cached = { state: s, version: viewVersion, view }
  return view
}

function subscribeView(fn: () => void) {
  viewListeners.add(fn)
  const off = outbox.subscribe(fn)
  return () => { viewListeners.delete(fn); off() }
}

export function useShoppingList(): ShoppingListView {
  return useSyncExternalStore(subscribeView, getView, getView)
}

/** Outbox count for the indicator/logout. */
export function usePendingCount(): number {
  return useSyncExternalStore(outbox.subscribe, outbox.getPendingCount, outbox.getPendingCount)
}

export function useLastSavedAt(): number | null {
  return useSyncExternalStore(outbox.subscribe, () => outbox.getState().savedAt, () => null)
}

/** test helper */
export function __resetStoreForTests() {
  loadStatus = 'idle'; loadError = null; refreshPromise = null; loadPromise = null; cached = null; bump()
}
