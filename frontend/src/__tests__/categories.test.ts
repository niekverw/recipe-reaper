import { describe, it, expect } from 'vitest'
import { INGREDIENT_CATEGORIES, getAllCategories, getCategoryById } from '../utils/categories'

describe('shopping list categories', () => {
  it('knows the four grocery sections added next to the original ones', () => {
    expect(getCategoryById('SPICES_HERBS')).toMatchObject({ name: 'Spices & Herbs' })
    expect(getCategoryById('BAKING')).toMatchObject({ name: 'Baking' })
    expect(getCategoryById('BREAKFAST_SPREADS')).toMatchObject({ name: 'Breakfast & Spreads' })
    expect(getCategoryById('WORLD_FOODS')).toMatchObject({ name: 'World Foods' })
  })

  it('keeps the original ids', () => {
    for (const id of ['PRODUCE', 'MEAT_SEAFOOD', 'DAIRY_EGGS', 'PANTRY', 'CANNED_JARRED', 'FROZEN', 'BAKERY', 'GRAINS_PASTA', 'SNACKS_BEVERAGES', 'PERSONAL_CARE', 'OTHER']) {
      expect(INGREDIENT_CATEGORIES[id].id).toBe(id)
    }
  })

  it('sorts in store-walk order with unique orders and OTHER last', () => {
    const all = getAllCategories()
    expect(new Set(all.map(c => c.sortOrder)).size).toBe(all.length)
    expect(all[0].id).toBe('PRODUCE')
    expect(all[all.length - 1].id).toBe('OTHER')
    const ids = all.map(c => c.id)
    expect(ids.indexOf('SPICES_HERBS')).toBeGreaterThan(ids.indexOf('PANTRY'))
    expect(ids.indexOf('CANNED_JARRED')).toBeGreaterThan(ids.indexOf('WORLD_FOODS'))
  })

  it('falls back to OTHER for unknown or inherited ids', () => {
    for (const id of ['', 'NOT_A_CATEGORY', 'constructor', 'toString', '__proto__']) {
      expect(getCategoryById(id).id).toBe('OTHER')
    }
  })
})
