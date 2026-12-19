import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as outbox from '../outbox'
import { apiService } from '../../services/api'
import { ApiError, NetworkError } from '../errors'
import { dbGet, dbSet, shoppingListKey, type OutboxOp, type ShoppingListRecord } from '../db'

let n = 0
async function fresh() {
  outbox.reset()
  await outbox.activate(`user${++n}`, null)
}

const put = () => vi.spyOn(apiService, 'updateShoppingListItem')
const del = () => vi.spyOn(apiService, 'deleteShoppingListItem')
const add = () => vi.spyOn(apiService, 'addToShoppingList')

beforeEach(async () => {
  vi.restoreAllMocks()
  outbox.setIdleHandler(null)
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  await fresh()
})
afterEach(() => { vi.useRealTimers() })

describe('outbox drain', () => {
  it('sends ops FIFO with Idempotency-Key and removes them on success', async () => {
    const calls: string[] = []
    put().mockImplementation(async (id, _d, o) => { calls.push(`put:${id}:${o?.idempotencyKey}`); return {} as never })
    del().mockImplementation(async (id, o) => { calls.push(`del:${id}:${o?.idempotencyKey}`); return { message: '' } })
    add().mockImplementation(async (d, o) => { calls.push(`add:${d.clientId}:${o?.idempotencyKey}`); return { message: '', items: [] } })

    const a = outbox.enqueue({ type: 'add', itemId: 'c1', payload: { ingredients: ['milk'], clientId: 'c1' } })!
    const b = outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })!
    const c = outbox.enqueue({ type: 'delete', itemId: 'y' })!
    await outbox.drain()

    expect(calls).toEqual([`add:c1:${a.opId}`, `put:x:${b.opId}`, `del:y:${c.opId}`])
    expect(outbox.getState().ops).toEqual([])
  })

  it('persists the queue to IndexedDB', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    await outbox.flushPersist()
    const key = outbox.getState().scopeKey!
    const rec = await dbGet<ShoppingListRecord>(key)
    expect(rec?.ops).toHaveLength(1)
    expect(key).toMatch(/^sl:user\d+:none$/)
    expect(shoppingListKey('u', 'h')).toBe('sl:u:h')
  })

  it('treats 404 on toggle/delete as done', async () => {
    put().mockRejectedValue(new ApiError('nope', 404))
    del().mockRejectedValue(new ApiError('nope', 404))
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    outbox.enqueue({ type: 'delete', itemId: 'y' })
    await outbox.drain()
    expect(outbox.getState().ops).toEqual([])
    expect(outbox.getState().failed).toEqual([])
  })

  it('refetches via the idle handler once the queue is empty', async () => {
    const idle = vi.fn()
    outbox.setIdleHandler(idle)
    put().mockResolvedValue({} as never)
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    await outbox.drain()
    expect(idle).toHaveBeenCalledTimes(1)
  })

  it('network error: keeps ops, does not count attempts, retries after 5s backoff', async () => {
    const spy = put().mockRejectedValueOnce(new NetworkError()).mockResolvedValue({} as never)
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await outbox.drain()
    expect(outbox.getState().ops).toHaveLength(1)
    expect(outbox.getState().ops[0].attempts).toBe(0)
    expect(outbox.getState().nextRetryAt).not.toBeNull()
    await vi.advanceTimersByTimeAsync(4_999)
    expect(spy).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2)
    await vi.waitFor(() => expect(outbox.getState().ops).toEqual([]))
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('backoff grows 5s → 15s → 60s and caps at 5min', async () => {
    put().mockRejectedValue(new NetworkError())
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const delays: number[] = []
    await outbox.drain()
    for (let i = 0; i < 6; i++) {
      delays.push(outbox.getState().nextRetryAt! - Date.now())
      await vi.advanceTimersByTimeAsync(delays[i] + 1)
      await vi.waitFor(() => expect(outbox.getState().nextRetryAt).not.toBeNull())
    }
    expect(delays.map(d => Math.round(d / 1000))).toEqual([5, 15, 60, 300, 300, 300])
  })

  it('429/5xx count attempts and move the op to failed after the cap', async () => {
    put().mockRejectedValue(new ApiError('busy', 429))
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await outbox.drain()
    for (let i = 1; i < outbox.MAX_ATTEMPTS; i++) {
      expect(outbox.getState().ops[0].attempts).toBe(i)
      await vi.advanceTimersByTimeAsync(outbox.getState().nextRetryAt! - Date.now() + 1)
      await vi.waitFor(() => expect(outbox.getState().ops[0]?.attempts !== i).toBe(true))
    }
    expect(outbox.getState().ops).toEqual([])
    expect(outbox.getState().failed).toHaveLength(1)
    expect(outbox.getState().failed[0].error).toBe('busy')
  })

  it('500 retries later and succeeds', async () => {
    put().mockRejectedValueOnce(new ApiError('boom', 500)).mockResolvedValue({} as never)
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await outbox.drain()
    expect(outbox.getState().ops[0].attempts).toBe(1)
    await vi.advanceTimersByTimeAsync(5_001)
    await vi.waitFor(() => expect(outbox.getState().ops).toEqual([]))
  })

  it('401 pauses (ops kept) and resume() drains again', async () => {
    const spy = put().mockRejectedValueOnce(new ApiError('auth', 401)).mockResolvedValue({} as never)
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    await outbox.drain()
    expect(outbox.getState().paused).toBe(true)
    expect(outbox.getState().ops).toHaveLength(1)
    await outbox.drain()
    expect(spy).toHaveBeenCalledTimes(1) // paused: nothing sent
    outbox.resume()
    await vi.waitFor(() => expect(outbox.getState().ops).toEqual([]))
    expect(outbox.getState().paused).toBe(false)
  })

  it('other 4xx moves the op to failed and continues with the next op; retry/discard work', async () => {
    put().mockRejectedValueOnce(new ApiError('bad', 400)).mockResolvedValue({} as never)
    del().mockResolvedValue({ message: '' })
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    outbox.enqueue({ type: 'delete', itemId: 'y' })
    await outbox.drain()
    expect(outbox.getState().failed.map(o => o.itemId)).toEqual(['x'])
    expect(outbox.getState().ops).toEqual([])

    outbox.retryFailed()
    await vi.waitFor(() => expect(outbox.getState().failed).toEqual([]))
    await vi.waitFor(() => expect(outbox.getState().ops).toEqual([]))

    put().mockRejectedValue(new ApiError('bad', 422))
    outbox.enqueue({ type: 'toggle', itemId: 'z', payload: { isCompleted: true } })
    await outbox.drain()
    expect(outbox.getState().failed).toHaveLength(1)
    outbox.discardFailed()
    expect(outbox.getState().failed).toEqual([])
  })

  it('is single-flight: concurrent drain() calls send each op once', async () => {
    let release!: () => void
    const spy = put().mockImplementation(() => new Promise(r => { release = () => r({} as never) }))
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    const p1 = outbox.drain()
    const p2 = outbox.drain()
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1))
    release()
    await Promise.all([p1, p2])
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('does not send while offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    const spy = put()
    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    await outbox.drain()
    expect(spy).not.toHaveBeenCalled()
    expect(outbox.getState().ops).toHaveLength(1)
  })
})

describe('held batches (Clear-all + Undo)', () => {
  it('holds deletes back, undo drops them and restores coalesced ops', async () => {
    const del_ = del().mockResolvedValue({ message: '' })
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    outbox.enqueue({ type: 'toggle', itemId: 'a', payload: { isCompleted: true } })
    const batch = outbox.enqueueHeld([{ type: 'delete', itemId: 'a' }, { type: 'delete', itemId: 'b' }])
    expect(outbox.getState().ops.map(o => o.type)).toEqual(['delete', 'delete'])
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    await outbox.drain()
    expect(del_).not.toHaveBeenCalled()

    outbox.rollbackHeld(batch)
    expect(outbox.getState().ops.map(o => [o.type, o.itemId])).toEqual([['toggle', 'a']])
  })

  it('releaseHeld sends the deletes', async () => {
    const del_ = del().mockResolvedValue({ message: '' })
    const batch = outbox.enqueueHeld([{ type: 'delete', itemId: 'a' }])
    outbox.releaseHeld(batch.heldIds)
    await vi.waitFor(() => expect(del_).toHaveBeenCalledTimes(1))
  })
})

describe('id remapping after a merged add', () => {
  it('rewrites later queued ops to the server id', async () => {
    add().mockResolvedValue({ message: '', items: [], idMap: { c1: 'server-1' } })
    const p = put().mockResolvedValue({} as never)
    outbox.enqueue({ type: 'add', itemId: 'c1', payload: { ingredients: ['milk'], clientId: 'c1' } })
    outbox.enqueue({ type: 'toggle', itemId: 'c1', payload: { isCompleted: true } })
    await outbox.drain()
    expect(p.mock.calls[0][0]).toBe('server-1')
    expect(outbox.getState().ops).toEqual([])
  })

  it('a 404 on the remapped id still counts as done', async () => {
    add().mockResolvedValue({ message: '', items: [], idMap: { c1: 'server-1' } })
    put().mockRejectedValue(new ApiError('gone', 404))
    outbox.enqueue({ type: 'add', itemId: 'c1', payload: { ingredients: ['milk'], clientId: 'c1' } })
    outbox.enqueue({ type: 'toggle', itemId: 'c1', payload: { isCompleted: true } })
    await outbox.drain()
    expect(outbox.getState().ops).toEqual([])
    expect(outbox.getState().failed).toEqual([])
  })
})

describe('multi-tab merge', () => {
  const mkOp = (opId: string, seq: number): OutboxOp => ({
    opId, seq, type: 'toggle', itemId: opId, payload: { isCompleted: true }, createdAt: Date.now() + seq, attempts: 0,
  })

  it('keeps ops another tab wrote instead of overwriting them', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    outbox.enqueue({ type: 'toggle', itemId: 'mine', payload: { isCompleted: true } })
    await outbox.flushPersist()
    const key = outbox.getState().scopeKey!
    const rec = (await dbGet<ShoppingListRecord>(key))!
    await dbSet(key, { ...rec, ops: [...rec.ops, mkOp('theirs', 99)] }) // "other tab" writes
    outbox.enqueue({ type: 'toggle', itemId: 'mine2', payload: { isCompleted: true } })
    await outbox.flushPersist()
    const after = (await dbGet<ShoppingListRecord>(key))!
    expect(after.ops.map(o => o.itemId).sort()).toEqual(['mine', 'mine2', 'theirs'])
    expect(outbox.getState().ops.map(o => o.itemId)).toContain('theirs')
  })

  it('does not resurrect an op another tab already completed', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    const a = outbox.enqueue({ type: 'toggle', itemId: 'a', payload: { isCompleted: true } })!
    await outbox.flushPersist()
    const key = outbox.getState().scopeKey!
    const rec = (await dbGet<ShoppingListRecord>(key))!
    await dbSet(key, { ...rec, ops: rec.ops.filter(o => o.opId !== a.opId) }) // other tab sent it
    outbox.enqueue({ type: 'toggle', itemId: 'b', payload: { isCompleted: true } })
    await outbox.flushPersist()
    const after = (await dbGet<ShoppingListRecord>(key))!
    expect(after.ops.map(o => o.itemId)).toEqual(['b'])
  })
})
