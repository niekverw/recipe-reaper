import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as outbox from '../outbox'
import { dbGet, dbSet, shoppingListKey, type ShoppingListRecord } from '../db'
import { apiService } from '../../services/api'
import { ApiError } from '../errors'

const online = (value: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, value })
const stored = (user: string) => dbGet<ShoppingListRecord>(shoppingListKey(user, null))
const toggle = (itemId: string) => outbox.enqueue({ type: 'toggle', itemId, payload: { isCompleted: true } })

beforeEach(() => {
  vi.restoreAllMocks()
  outbox.setIdleHandler(null)
  online(true)
})

describe('outbox merge with disk', () => {
  it('keeps a rejected op as failed, and a retried one as queued', async () => {
    await outbox.activate('failed', null)
    vi.spyOn(apiService, 'addToShoppingList').mockRejectedValue(new ApiError('Nope', 400))
    outbox.enqueue({ type: 'add', itemId: 'x', payload: { ingredients: ['milk'] } })
    await outbox.drain()
    await outbox.flushPersist()
    expect(outbox.getState().failed.map(o => o.itemId)).toEqual(['x'])
    expect((await stored('failed'))!.failed).toHaveLength(1)
    expect((await stored('failed'))!.ops).toEqual([])

    online(false)
    outbox.retryFailed()
    await outbox.flushPersist()
    expect(outbox.getState().ops.map(o => o.itemId)).toEqual(['x'])
    expect(outbox.getState().failed).toEqual([])
    expect((await stored('failed'))!.ops).toHaveLength(1)
  })

  it('follows an op that another tab moved to failed', async () => {
    online(false)
    await outbox.activate('moved', null)
    toggle('x')
    await outbox.flushPersist()
    const rec = (await stored('moved'))!
    await dbSet(shoppingListKey('moved', null), { ...rec, ops: [], failed: rec.ops })
    toggle('y') // any write merges first
    await outbox.flushPersist()
    expect(outbox.getState().ops.map(o => o.itemId)).toEqual(['y'])
    expect(outbox.getState().failed.map(o => o.itemId)).toEqual(['x'])
  })
})

describe('outbox drain', () => {
  it('sends an op enqueued during the post-drain refresh', async () => {
    await outbox.activate('idle', null)
    const put = vi.spyOn(apiService, 'updateShoppingListItem').mockResolvedValue({} as never)
    let release!: () => void
    const refresh = vi.fn().mockImplementationOnce(() => new Promise<void>(r => { release = r }))
    outbox.setIdleHandler(refresh)
    toggle('a')
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
    toggle('b')
    const done = outbox.drain()
    release()
    await done
    expect(put.mock.calls.map(c => c[0])).toEqual(['a', 'b'])
    expect(outbox.getState().ops).toEqual([])
  })
})
