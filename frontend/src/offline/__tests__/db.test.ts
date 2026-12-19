import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { dbGet, dbSet, dbKeys, ensureOwner, wipeAll, getOwner } from '../db'

beforeEach(async () => { await wipeAll() })

describe('ensureOwner / wipeAll', () => {
  it('records the owner and keeps data for the same user', async () => {
    expect(await ensureOwner({ id: 'u1', householdId: 'h1' })).toMatchObject({ wiped: false, householdChanged: false })
    await dbSet('sl:u1:h1', { ops: [] })
    expect(await ensureOwner({ id: 'u1', householdId: 'h1' })).toMatchObject({ wiped: false })
    expect(await dbGet('sl:u1:h1')).toEqual({ ops: [] })
    expect((await getOwner())?.userId).toBe('u1')
  })

  it('wipes everything when a different user signs in', async () => {
    await ensureOwner({ id: 'u1' })
    await dbSet('sl:u1:none', { ops: [1] })
    await dbSet('recent:u1', { ids: [] })
    localStorage.setItem('recipe-draft:new', '{}')
    const res = await ensureOwner({ id: 'u2' })
    expect(res.wiped).toBe(true)
    expect(await dbKeys()).toEqual(['owner'])
    expect((await getOwner())?.userId).toBe('u2')
    expect(localStorage.getItem('recipe-draft:new')).toBeNull()
  })

  it('reports a household change for the same user without wiping', async () => {
    await ensureOwner({ id: 'u1', householdId: 'h1' })
    await dbSet('sl:u1:h1', { ops: [] })
    const res = await ensureOwner({ id: 'u1', householdId: 'h2' })
    expect(res).toMatchObject({ wiped: false, householdChanged: true, previousHouseholdId: 'h1' })
    expect(await dbGet('sl:u1:h1')).toBeDefined()
  })

  it('wipeAll clears the store, the recipe-images cache and notifies listeners', async () => {
    const deleteCache = vi.fn().mockResolvedValue(true)
    ;(globalThis as any).caches = { delete: deleteCache }
    await dbSet('x', 1)
    await wipeAll()
    expect(await dbKeys()).toEqual([])
    expect(deleteCache).toHaveBeenCalledWith('recipe-images')
    delete (globalThis as any).caches
  })
})
