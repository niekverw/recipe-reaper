/**
 * Shopping-list outbox: durable queue of user changes made while (possibly) offline.
 *
 * - State is per (user, household) scope and persisted to IndexedDB (db.ts) on every change.
 * - drain() sends ops FIFO, one at a time (single-flight, navigator.locks when available),
 *   each with `Idempotency-Key: opId`, so a replay after a lost response is a server no-op.
 * - Triggers: enqueue, `online`, tab becoming visible, activate(), resume(), backoff timer.
 */
import {
  dbDel, dbGet, dbSet, onWipe, shoppingListKey,
  type OutboxOp, type OutboxOpType, type ShoppingListRecord,
} from './db'
import { isApiError, isNetworkError } from './errors'
import { apiService, type ShoppingListItem } from '../services/api'

export const BACKOFF_MS = [5_000, 15_000, 60_000, 300_000]
export const MAX_ATTEMPTS = 8

export interface OutboxState {
  scopeKey: string | null
  ready: boolean
  items: ShoppingListItem[] | null
  savedAt: number | null
  ops: OutboxOp[]
  failed: OutboxOp[]
  /** 401 received: ops are kept, user must sign in again. */
  paused: boolean
  draining: boolean
  nextRetryAt: number | null
}

const initialState = (): OutboxState => ({
  scopeKey: null, ready: false, items: null, savedAt: null, ops: [], failed: [],
  paused: false, draining: false, nextRetryAt: null,
})

let state: OutboxState = initialState()
const listeners = new Set<() => void>()
let seqCounter = 0
let generation = 0 // bumped on reset so late async work doesn't resurrect wiped data
let persistChain: Promise<void> = Promise.resolve()
let drainPromise: Promise<void> | null = null
let inFlightOpId: string | null = null
let backoffIndex = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null
let idleHandler: (() => Promise<void> | void) | null = null
let listenersAttached = false
let completedOps = new Set<string>()
/** Bumped every time an op is successfully applied on the server (lets the store detect stale GETs). */
let drainEpoch = 0

function setState(patch: Partial<OutboxState>) {
  state = { ...state, ...patch }
  listeners.forEach(l => l())
}

export const getState = () => state
export const getDrainEpoch = () => drainEpoch
export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export const getPendingCount = () => state.ops.length
export const getUnsyncedCount = () => state.ops.length + state.failed.length

/** Called after the queue empties; the shopping list store uses it to refetch the server list. */
export function setIdleHandler(fn: (() => Promise<void> | void) | null) { idleHandler = fn }

const PERSIST_LOCK = 'rr-shopping-outbox-persist'
/** Op ids we last saw on disk; lets a merge tell "removed by another tab" from "added by another tab". */
let lastSeenIds = new Set<string>()
let channel: BroadcastChannel | null = null

function withPersistLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined
  if (locks?.request) return locks.request(PERSIST_LOCK, fn) as Promise<T>
  return fn() // no Web Locks: best effort, merge still narrows the race window
}

const byAge = (a: OutboxOp, b: OutboxOp) => a.createdAt - b.createdAt || a.seq - b.seq

function mergeOps(mem: OutboxOp[], disk: OutboxOp[]): OutboxOp[] {
  const diskIds = new Set(disk.map(o => o.opId))
  const memIds = new Set(mem.map(o => o.opId))
  const keptMem = mem.filter(o => diskIds.has(o.opId) || !lastSeenIds.has(o.opId)) // gone from disk => finished elsewhere
  const added = disk.filter(o => !o.held && !memIds.has(o.opId) && !lastSeenIds.has(o.opId)) // new from another tab (held ops stay private to their tab until released)
  if (!added.length && keptMem.length === mem.length) return mem
  return [...keptMem, ...added].sort(byAge)
}

/** Merge what is on disk (other tabs) into memory. Must run under the persist lock. */
function mergeFromDisk(rec: ShoppingListRecord | undefined) {
  if (!rec) return
  const ops = mergeOps(state.ops, rec.ops ?? [])
  const failed = mergeOps(state.failed, rec.failed ?? [])
  const patch: Partial<OutboxState> = {}
  if (ops !== state.ops) patch.ops = ops
  if (failed !== state.failed) patch.failed = failed
  if (rec.items && (rec.savedAt ?? 0) > (state.savedAt ?? 0)) { patch.items = rec.items; patch.savedAt = rec.savedAt }
  if (Object.keys(patch).length) setState(patch)
  for (const o of ops) seqCounter = Math.max(seqCounter, o.seq)
}

function persist(): Promise<void> {
  const key = state.scopeKey
  if (!key || !state.ready) return persistChain
  const gen = generation
  persistChain = persistChain.then(() => withPersistLock(async () => {
    if (gen !== generation) return
    mergeFromDisk(await dbGet<ShoppingListRecord>(key))
    if (gen !== generation) return
    const record: ShoppingListRecord = {
      items: state.items, savedAt: state.savedAt, ops: state.ops, failed: state.failed,
    }
    await dbSet(key, record)
    lastSeenIds = new Set([...state.ops, ...state.failed].map(o => o.opId))
    channel?.postMessage({ key })
  })).catch(e => console.warn('outbox persist failed', e))
  return persistChain
}

/** Another tab changed the record: merge it in (read-only, no echo). */
function reloadFromDisk() {
  const key = state.scopeKey
  if (!key || !state.ready) return
  const gen = generation
  persistChain = persistChain.then(() => withPersistLock(async () => {
    if (gen !== generation) return
    mergeFromDisk(await dbGet<ShoppingListRecord>(key))
    if (gen !== generation) return
    lastSeenIds = new Set([...state.ops, ...state.failed].map(o => o.opId))
    void drain()
  })).catch(() => {})
}

function openChannel() {
  if (channel || typeof BroadcastChannel === 'undefined') return
  channel = new BroadcastChannel('rr-shopping-outbox')
  channel.onmessage = ev => { if (ev.data?.key === state.scopeKey) reloadFromDisk() }
}

export const flushPersist = () => persistChain

function clearRetryTimer() {
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = null
}

function resetMemory() {
  generation++
  clearRetryTimer()
  backoffIndex = 0
  inFlightOpId = null
  completedOps = new Set()
  seqCounter = 0
  lastSeenIds = new Set()
  state = initialState()
  listeners.forEach(l => l())
}

/** Drop all in-memory state (logout / wipeAll). Persisted data is removed by wipeAll(). */
export function reset() { resetMemory() }
onWipe(reset)

function attachListeners() {
  if (listenersAttached || typeof window === 'undefined') return
  listenersAttached = true
  window.addEventListener('online', () => { backoffIndex = 0; void drain() })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void drain()
  })
}

/** Load the persisted record for this scope and start draining. */
export async function activate(userId: string, householdId: string | null | undefined): Promise<void> {
  const key = shoppingListKey(userId, householdId)
  if (state.scopeKey === key) return
  attachListeners()
  openChannel()
  resetMemory()
  const gen = generation
  setState({ scopeKey: key, ready: false })
  const rec = await dbGet<ShoppingListRecord>(key)
  if (gen !== generation) return
  lastSeenIds = new Set([...(rec?.ops ?? []), ...(rec?.failed ?? [])].map(o => o.opId))
  const ops = (rec?.ops ?? []).map(o => ({ ...o, held: undefined })) // leftover holds (closed mid-Undo) are released
  seqCounter = Math.max(0, ...ops.map(o => o.seq), ...(rec?.failed ?? []).map(o => o.seq))
  setState({
    ready: true,
    items: rec?.items ?? null,
    savedAt: rec?.savedAt ?? null,
    ops,
    failed: rec?.failed ?? [],
  })
  if (ops.length) void drain()
}

export interface EnqueueInput {
  type: OutboxOpType
  itemId: string
  payload?: Record<string, unknown>
}

function makeOp(input: EnqueueInput, held?: boolean): OutboxOp {
  return {
    opId: crypto.randomUUID(),
    seq: ++seqCounter,
    type: input.type,
    itemId: input.itemId,
    payload: input.payload ?? {},
    createdAt: Date.now(),
    attempts: 0,
    ...(held ? { held: true } : {}),
  }
}

/** Pure coalescing: returns the new op list after applying `input` (op = created op or null). */
export function coalesce(
  ops: OutboxOp[], input: EnqueueInput, inFlight: string | null, held?: boolean,
): { ops: OutboxOp[]; op: OutboxOp | null } {
  const keep = (o: OutboxOp) => o.opId === inFlight // never touch the op currently being sent
  if (input.type === 'toggle') {
    const next = ops.filter(o => keep(o) || !(o.type === 'toggle' && o.itemId === input.itemId && !o.held))
    const op = makeOp(input, held)
    return { ops: [...next, op], op }
  }
  if (input.type === 'delete') {
    const unsentAdd = ops.find(o => o.type === 'add' && o.itemId === input.itemId && !keep(o))
    if (unsentAdd) {
      // the item never reached the server: cancel add + everything touching it
      return { ops: ops.filter(o => keep(o) || o.itemId !== input.itemId), op: null }
    }
    if (ops.some(o => o.type === 'delete' && o.itemId === input.itemId)) return { ops, op: null }
    const next = ops.filter(o => keep(o) || !(o.type === 'toggle' && o.itemId === input.itemId))
    const op = makeOp(input, held)
    return { ops: [...next, op], op }
  }
  const op = makeOp(input, held)
  return { ops: [...ops, op], op }
}

export function enqueue(input: EnqueueInput): OutboxOp | null {
  const res = coalesce(state.ops, input, inFlightOpId)
  setState({ ops: res.ops })
  void persist()
  void drain()
  return res.op
}

export interface HeldBatch { checkpoint: OutboxOp[]; heldIds: string[] }

/** Enqueue ops that are shown optimistically but not sent until releaseHeld() (Clear-all + Undo). */
export function enqueueHeld(inputs: EnqueueInput[]): HeldBatch {
  const checkpoint = state.ops.map(o => ({ ...o }))
  let ops = state.ops
  const heldIds: string[] = []
  for (const input of inputs) {
    const res = coalesce(ops, input, inFlightOpId, true)
    ops = res.ops
    if (res.op) heldIds.push(res.op.opId)
  }
  setState({ ops })
  void persist()
  return { checkpoint, heldIds }
}

export function releaseHeld(heldIds: string[]) {
  const ids = new Set(heldIds)
  if (!state.ops.some(o => ids.has(o.opId))) return
  setState({ ops: state.ops.map(o => (ids.has(o.opId) ? { ...o, held: undefined } : o)) })
  void persist()
  void drain()
}

/** Undo: drop the held ops and restore anything coalescing removed (that wasn't sent meanwhile). */
export function rollbackHeld(batch: HeldBatch) {
  const ids = new Set(batch.heldIds)
  const remaining = state.ops.filter(o => !ids.has(o.opId))
  const present = new Set(remaining.map(o => o.opId))
  const restored = batch.checkpoint.filter(o => !present.has(o.opId) && !completedOps.has(o.opId))
  setState({ ops: [...remaining, ...restored].sort((a, b) => a.seq - b.seq) })
  void persist()
  void drain()
}

export function setSnapshot(items: ShoppingListItem[]) {
  setState({ items, savedAt: Date.now() })
  void persist()
}

async function send(op: OutboxOp): Promise<Record<string, string> | undefined> {
  const opts = { idempotencyKey: op.opId }
  const p = op.payload as Record<string, unknown>
  switch (op.type) {
    case 'add': {
      const res = await apiService.addToShoppingList({
        ingredients: p.ingredients as string[],
        recipeId: p.recipeId as string | undefined,
        recipeName: p.recipeName as string | undefined,
        scale: p.scale as number | undefined,
        clientId: (p.clientId as string | undefined) ?? op.itemId,
      }, opts)
      return res?.idMap
    }
    case 'toggle':
      await apiService.updateShoppingListItem(op.itemId, { isCompleted: !!p.isCompleted }, opts)
      return
    case 'delete':
      await apiService.deleteShoppingListItem(op.itemId, opts)
      return
  }
}

/**
 * An add can land on a different row than the optimistic one (merged into an existing item).
 * Point later queued ops (and the snapshot) at the real id so they don't 404 and get dropped.
 */
function remapIds(idMap: Record<string, string> | undefined) {
  const entries = Object.entries(idMap ?? {}).filter(([from, to]) => from !== to)
  if (!entries.length) return
  const map = new Map(entries)
  const fix = (o: OutboxOp) => (map.has(o.itemId) ? { ...o, itemId: map.get(o.itemId)! } : o)
  setState({
    ops: state.ops.map(fix),
    failed: state.failed.map(fix),
    items: state.items ? state.items.map(i => (map.has(i.id) ? { ...i, id: map.get(i.id)! } : i)) : state.items,
  })
}

function scheduleBackoff() {
  clearRetryTimer()
  const delay = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)]
  backoffIndex++
  setState({ nextRetryAt: Date.now() + delay })
  retryTimer = setTimeout(() => { retryTimer = null; setState({ nextRetryAt: null }); void drain() }, delay)
}

function removeOp(opId: string, patch?: Partial<OutboxState>) {
  setState({ ops: state.ops.filter(o => o.opId !== opId), ...patch })
}

function failOp(op: OutboxOp, message: string) {
  setState({
    ops: state.ops.filter(o => o.opId !== op.opId),
    failed: [...state.failed, { ...op, error: message }],
  })
}

async function runDrain(): Promise<void> {
  const key = state.scopeKey
  const gen = generation
  if (!key || !state.ready || state.paused) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  clearRetryTimer()
  setState({ draining: true, nextRetryAt: null })
  let blocked = false
  try {
    for (;;) {
      if (gen !== generation) return
      const op = state.ops[0]
      if (!op) break
      if (op.held) { blocked = true; break }
      inFlightOpId = op.opId
      let idMap: Record<string, string> | undefined
      try {
        idMap = await send(op)
      } catch (err) {
        inFlightOpId = null
        if (gen !== generation) return
        if (isApiError(err) && err.status === 404 && op.type !== 'add') {
          // already gone on the server: that's the desired end state
        } else if (isNetworkError(err)) {
          scheduleBackoff() // network failures never count as attempts
          blocked = true
          break
        } else if (isApiError(err) && err.status === 401) {
          setState({ paused: true })
          blocked = true
          break
        } else if (!isApiError(err) || err.status === 429 || err.status >= 500) {
          const attempts = op.attempts + 1
          if (attempts >= MAX_ATTEMPTS) {
            failOp(op, err instanceof Error ? err.message : 'Failed to sync')
            void persist()
            continue
          }
          setState({ ops: state.ops.map(o => (o.opId === op.opId ? { ...o, attempts } : o)) })
          void persist()
          scheduleBackoff()
          blocked = true
          break
        } else {
          failOp(op, err.message)
          void persist()
          continue
        }
      }
      inFlightOpId = null
      if (gen !== generation) return
      completedOps.add(op.opId)
      drainEpoch++
      backoffIndex = 0
      removeOp(op.opId)
      remapIds(idMap)
      void persist()
    }
  } finally {
    inFlightOpId = null
    if (gen === generation) setState({ draining: false })
  }
  if (gen === generation && !blocked && state.ops.length === 0) {
    try { await idleHandler?.() } catch (e) { console.warn('post-drain refresh failed', e) }
  }
}

/** Send queued ops now. Safe to call from anywhere; concurrent calls share one run. */
export function drain(): Promise<void> {
  if (drainPromise) return drainPromise
  if (state.ops.length === 0) return Promise.resolve()
  const run = async () => {
    const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined
    if (locks?.request) {
      await locks.request('rr-shopping-outbox', { ifAvailable: true }, async lock => {
        if (lock) await runDrain()
      })
    } else {
      await runDrain()
    }
  }
  drainPromise = run().catch(e => console.warn('drain failed', e)).finally(() => { drainPromise = null })
  return drainPromise
}

/** After a 401 pause: the user signed in again. */
export function resume() {
  if (!state.paused) return
  backoffIndex = 0
  setState({ paused: false })
  void drain()
}

export function retryFailed() {
  if (!state.failed.length) return
  const revived = state.failed.map(o => ({ ...o, attempts: 0, error: undefined }))
  setState({ failed: [], ops: [...state.ops, ...revived].sort((a, b) => a.seq - b.seq) })
  void persist()
  void drain()
}

export function discardFailed() {
  if (!state.failed.length) return
  setState({ failed: [] })
  void persist()
  void Promise.resolve(idleHandler?.()).catch(() => {})
}

/** Number of unsynced changes stored for another scope (e.g. a previous household). */
export async function getStoredOpCount(userId: string, householdId: string | null): Promise<number> {
  const rec = await dbGet<ShoppingListRecord>(shoppingListKey(userId, householdId))
  return (rec?.ops.length ?? 0) + (rec?.failed.length ?? 0)
}

export async function discardStored(userId: string, householdId: string | null): Promise<void> {
  await dbDel(shoppingListKey(userId, householdId))
}
