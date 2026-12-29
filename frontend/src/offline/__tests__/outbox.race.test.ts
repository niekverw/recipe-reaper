import 'fake-indexeddb/auto'
import { describe, it, expect, vi } from 'vitest'

// Holds the next IndexedDB write open so an op can finish while it is in progress
const gate = vi.hoisted(() => ({ next: null as Promise<void> | null }))
vi.mock('../db', async importOriginal => {
  const db = await importOriginal<typeof import('../db')>()
  return {
    ...db,
    dbSet: async (key: string, value: unknown) => {
      const wait = gate.next
      gate.next = null
      await db.dbSet(key, value)
      await wait
    },
  }
})

import * as outbox from '../outbox'
import { apiService } from '../../services/api'

const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>(r => { resolve = r })
  return { promise, resolve }
}

describe('outbox persist race', () => {
  it('does not send an op again when it finishes while the queue is being written', async () => {
    await outbox.activate('race', null)
    const sent = deferred()
    const put = vi.spyOn(apiService, 'updateShoppingListItem')
      .mockImplementation(async () => { await sent.promise; return {} as never })
    const write = deferred()
    gate.next = write.promise

    outbox.enqueue({ type: 'toggle', itemId: 'x', payload: { isCompleted: true } })
    await vi.waitFor(() => expect(gate.next).toBeNull()) // the write has started
    sent.resolve()
    await vi.waitFor(() => expect(outbox.getState().ops).toEqual([]))
    write.resolve()
    await outbox.flushPersist()
    await outbox.drain()

    expect(outbox.getState().ops).toEqual([])
    expect(put).toHaveBeenCalledTimes(1)
  })
})
