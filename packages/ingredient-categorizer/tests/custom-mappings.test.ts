import { describe, expect, it } from '@jest/globals'
import {
  IngredientCategorizer,
  ingredientCategorizer,
  categorizeIngredient,
  DEFAULT_INGREDIENT_MAPPINGS,
  INGREDIENT_CATEGORIES
} from '../src'
import type { IngredientMapping } from '../src'

describe('custom mappings', () => {
  it('replaces the built-in list when `mappings` is given', () => {
    const c = new IngredientCategorizer({
      mappings: [{ displayName: 'Tomaten', category: 'PRODUCE', keywords: ['tomaat', 'tomaten'] }]
    })
    const r = c.categorizeIngredient('2 tomaten')
    expect(r.displayName).toBe('Tomaten')
    expect(r.category).toBe(INGREDIENT_CATEGORIES.PRODUCE)
    // built-in "milk" is gone
    expect(c.categorizeIngredient('milk').category.id).toBe('OTHER')
    expect(c.categorizeIngredient('milk').confidence).toBe(0.1)
  })

  it('extends the built-in list with `extendMappings`', () => {
    const c = new IngredientCategorizer({
      extendMappings: [{ displayName: 'Dragon Fruit', category: 'PRODUCE', keywords: ['dragon fruit'] }]
    })
    expect(c.categorizeIngredient('1 dragon fruit').displayName).toBe('Dragon Fruit')
    expect(c.categorizeIngredient('2 cups chopped tomato').displayName).toBe('Tomatoes')
  })

  it('prefers `extendMappings` entries over built-ins on equal score', () => {
    const builtIn = ingredientCategorizer.categorizeIngredient('tomato')
    expect(builtIn.displayName).toBe('Tomatoes')
    const c = new IngredientCategorizer({
      extendMappings: [{ displayName: 'My Tomatoes', category: 'PRODUCE', keywords: ['tomato'] }]
    })
    expect(c.categorizeIngredient('tomato').displayName).toBe('My Tomatoes')
  })

  it('lets an extension override a built-in keyword even in a later category', () => {
    // Built-in "tomato" is PRODUCE (sortOrder 1); the extension is PANTRY (sortOrder 4).
    const c = new IngredientCategorizer({
      extendMappings: [{ displayName: 'Tomato Paste Thing', category: 'PANTRY', keywords: ['Tomato'] }]
    })
    for (const text of ['tomato', '2 tomatoes', '1 ripe tomato']) {
      const r = c.categorizeIngredient(text)
      expect(r.displayName).toBe('Tomato Paste Thing')
      expect(r.category.id).toBe('PANTRY')
    }
    // A more specific built-in keyword still wins.
    expect(c.categorizeIngredient('cherry tomatoes').displayName)
      .toBe(ingredientCategorizer.categorizeIngredient('cherry tomatoes').displayName)
    // The default singleton is unaffected.
    expect(ingredientCategorizer.categorizeIngredient('tomato').category.id).toBe('PRODUCE')
  })

  it('lets an extension override a keyword from custom `mappings`', () => {
    const c = new IngredientCategorizer({
      mappings: [{ displayName: 'Rice', category: 'GRAINS_PASTA', keywords: ['rice', 'risotto rice'] }],
      extendMappings: [{ displayName: 'Rice (frozen)', category: 'FROZEN', keywords: ['rice'] }]
    })
    expect(c.categorizeIngredient('rice').displayName).toBe('Rice (frozen)')
    expect(c.categorizeIngredient('risotto rice').displayName).toBe('Rice')
  })

  it('copies custom mappings, so later mutation has no effect', () => {
    const mine: IngredientMapping = { displayName: 'Pitaya', category: 'PRODUCE', keywords: ['pitaya'] }
    const c = new IngredientCategorizer({ extendMappings: [mine] })
    mine.category = 'NOPE' as IngredientMapping['category']
    mine.keywords.push('milk')
    expect(c.categorizeIngredient('pitaya').category.id).toBe('PRODUCE')
    expect(c.categorizeIngredient('milk').displayName).not.toBe('Pitaya')
  })

  it('does not mutate the default singleton', () => {
    new IngredientCategorizer({ mappings: [{ displayName: 'X', category: 'OTHER', keywords: ['x'] }] })
    expect(ingredientCategorizer.categorizeIngredient('tomato').displayName).toBe('Tomatoes')
  })

  describe('unknown category handling', () => {
    it('throws a clear RangeError at construction', () => {
      const bad = [{ displayName: 'Thing', category: 'NOPE', keywords: ['thing'] }] as unknown as IngredientMapping[]
      expect(() => new IngredientCategorizer({ mappings: bad })).toThrow(RangeError)
      expect(() => new IngredientCategorizer({ extendMappings: bad })).toThrow(/unknown category "NOPE"/)
    })

    it('rejects inherited property names as categories', () => {
      const bad = [{ displayName: 'Thing', category: 'toString', keywords: ['thing'] }] as unknown as IngredientMapping[]
      expect(() => new IngredientCategorizer({ mappings: bad })).toThrow(RangeError)
    })

    it('throws a TypeError for malformed mappings', () => {
      const bad = [{ displayName: 'Thing', category: 'OTHER', keywords: 'thing' }] as unknown as IngredientMapping[]
      expect(() => new IngredientCategorizer({ mappings: bad })).toThrow(TypeError)
    })
  })
})

describe('getCategoryById', () => {
  it('returns categories by id', () => {
    expect(ingredientCategorizer.getCategoryById('PRODUCE')).toBe(INGREDIENT_CATEGORIES.PRODUCE)
  })

  it('returns null for unknown and inherited property names', () => {
    expect(ingredientCategorizer.getCategoryById('toString')).toBeNull()
    expect(ingredientCategorizer.getCategoryById('__proto__')).toBeNull()
    expect(ingredientCategorizer.getCategoryById('constructor')).toBeNull()
    expect(ingredientCategorizer.getCategoryById('NOPE')).toBeNull()
  })
})

describe('INGREDIENT_CATEGORIES', () => {
  it('is deeply frozen', () => {
    expect(Object.isFrozen(INGREDIENT_CATEGORIES)).toBe(true)
    for (const category of Object.values(INGREDIENT_CATEGORIES)) {
      expect(Object.isFrozen(category)).toBe(true)
    }
    expect(() => {
      ;(INGREDIENT_CATEGORIES.PRODUCE as { name: string }).name = 'Hacked'
    }).toThrow(TypeError)
  })

  it('returns the shared frozen category in results', () => {
    const r = categorizeIngredient('tomato')
    expect(r.category).toBe(INGREDIENT_CATEGORIES.PRODUCE)
    expect(Object.isFrozen(r.category)).toBe(true)
  })
})

describe('categorizeIngredient convenience export', () => {
  it('uses the default singleton', () => {
    expect(categorizeIngredient('2 cups chopped tomato')).toEqual(
      ingredientCategorizer.categorizeIngredient('2 cups chopped tomato')
    )
  })

  it('treats empty and non-string input as empty', () => {
    expect(categorizeIngredient('').category.id).toBe('OTHER')
    expect(categorizeIngredient(undefined as unknown as string).category.id).toBe('OTHER')
    expect(categorizeIngredient(42 as unknown as string).confidence).toBe(0.1)
  })
})

describe('DEFAULT_INGREDIENT_MAPPINGS', () => {
  it('exposes the built-in data, frozen', () => {
    expect(DEFAULT_INGREDIENT_MAPPINGS.length).toBeGreaterThan(300)
    expect(Object.isFrozen(DEFAULT_INGREDIENT_MAPPINGS)).toBe(true)
    expect(Object.isFrozen(DEFAULT_INGREDIENT_MAPPINGS[0])).toBe(true)
    expect(Object.isFrozen(DEFAULT_INGREDIENT_MAPPINGS[0].keywords)).toBe(true)
    expect(DEFAULT_INGREDIENT_MAPPINGS.some(m => m.displayName === 'Tomatoes')).toBe(true)
  })

  it('every default category is valid, so defaults can be reused in a custom list', () => {
    const c = new IngredientCategorizer({
      mappings: [...DEFAULT_INGREDIENT_MAPPINGS, { displayName: 'Stroopwafel', category: 'SNACKS_BEVERAGES', keywords: ['stroopwafel'] }]
    })
    expect(c.categorizeIngredient('stroopwafel').displayName).toBe('Stroopwafel')
    expect(c.categorizeIngredient('tomato').displayName).toBe('Tomatoes')
  })
})
