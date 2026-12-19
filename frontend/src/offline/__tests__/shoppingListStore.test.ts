import { describe, it, expect } from 'vitest'
import { applyOps, pendingItemIds } from '../shoppingListStore'
import { coalesce } from '../outbox'
import type { OutboxOp } from '../db'
import type { ShoppingListItem } from '../../services/api'

const item = (id: string, over: Partial<ShoppingListItem> = {}): ShoppingListItem => ({
  id, userId: 'u', ingredient: id, isCompleted: false, createdAt: '', updatedAt: '', ...over,
})
let seq = 0
const op = (type: OutboxOp['type'], itemId: string, payload: Record<string, unknown> = {}): OutboxOp => ({
  opId: `op${++seq}`, seq, type, itemId, payload, createdAt: 1000, attempts: 0,
})

describe('applyOps', () => {
  it('overlays toggle, delete and add on the snapshot without mutating it', () => {
    const snapshot = [item('a'), item('b')]
    const ops = [
      op('toggle', 'a', { isCompleted: true }),
      op('delete', 'b'),
      op('add', 'c1', { ingredients: ['milk'], clientId: 'c1' }),
    ]
    const out = applyOps(snapshot, ops)
    expect(out.map(i => i.id)).toEqual(['c1', 'a'])
    expect(out.find(i => i.id === 'a')!.isCompleted).toBe(true)
    expect(out[0].ingredient).toBe('milk')
    expect(snapshot[0].isCompleted).toBe(false)
    expect(snapshot).toHaveLength(2)
  })

  it('applies ops in seq order and ignores ops on unknown ids', () => {
    const out = applyOps([item('a')], [
      op('toggle', 'a', { isCompleted: false }),
      op('toggle', 'zzz', { isCompleted: true }),
    ])
    expect(out).toEqual([item('a')])
  })

  it('does not duplicate an add already present in the snapshot', () => {
    const out = applyOps([item('c1')], [op('add', 'c1', { ingredients: ['x'] })])
    expect(out).toHaveLength(1)
  })

  it('pendingItemIds lists every item referenced by ops', () => {
    expect([...pendingItemIds([op('toggle', 'a'), op('delete', 'b')])].sort()).toEqual(['a', 'b'])
  })
})

describe('coalesce', () => {
  it('keeps only the last toggle per item', () => {
    let ops: OutboxOp[] = []
    ops = coalesce(ops, { type: 'toggle', itemId: 'a', payload: { isCompleted: true } }, null).ops
    ops = coalesce(ops, { type: 'toggle', itemId: 'b', payload: { isCompleted: true } }, null).ops
    ops = coalesce(ops, { type: 'toggle', itemId: 'a', payload: { isCompleted: false } }, null).ops
    expect(ops.map(o => [o.itemId, o.payload.isCompleted])).toEqual([['b', true], ['a', false]])
  })

  it('delete drops earlier toggles of the item', () => {
    let ops = coalesce([], { type: 'toggle', itemId: 'a', payload: { isCompleted: true } }, null).ops
    ops = coalesce(ops, { type: 'delete', itemId: 'a' }, null).ops
    expect(ops.map(o => o.type)).toEqual(['delete'])
  })

  it('delete of an unsent add cancels both (and its toggles)', () => {
    let ops = coalesce([], { type: 'add', itemId: 'n', payload: { ingredients: ['x'] } }, null).ops
    ops = coalesce(ops, { type: 'toggle', itemId: 'n', payload: { isCompleted: true } }, null).ops
    const res = coalesce(ops, { type: 'delete', itemId: 'n' }, null)
    expect(res.ops).toEqual([])
    expect(res.op).toBeNull()
  })

  it('never cancels an add that is currently in flight', () => {
    const ops = coalesce([], { type: 'add', itemId: 'n', payload: { ingredients: ['x'] } }, null).ops
    const res = coalesce(ops, { type: 'delete', itemId: 'n' }, ops[0].opId)
    expect(res.ops.map(o => o.type)).toEqual(['add', 'delete'])
  })

  it('does not enqueue a second delete for the same item', () => {
    let ops = coalesce([], { type: 'delete', itemId: 'a' }, null).ops
    ops = coalesce(ops, { type: 'delete', itemId: 'a' }, null).ops
    expect(ops).toHaveLength(1)
  })
})
