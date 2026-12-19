import { describe, it, expect } from 'vitest'
import { getFormChanges } from './formChanges'
import type { RecipeFormData } from '../types'

const base: RecipeFormData = {
  name: 'Soup', description: 'Tasty soup', ingredients: '1 cup water', instructions: 'boil',
  prepTimeMinutes: 5, servings: 2, tags: ['dinner'], visibility: 'household', language: 'en', image: '/a.jpg'
}

describe('getFormChanges', () => {
  it('returns nothing when identical', () => {
    expect(getFormChanges(base, { ...base })).toEqual([])
  })

  it('returns only the changed fields', () => {
    const r = getFormChanges(base, { ...base, name: 'Stew', servings: 4, tags: ['dinner', 'quick'], visibility: 'public', image: '/b.jpg' })
    expect(r.map(c => c.key)).toEqual(['name', 'servings', 'tags', 'visibility', 'image'])
    expect(r.find(c => c.key === 'servings')).toMatchObject({ before: '2', after: '4' })
  })

  it('treats a cleared optional number as a change and ignores CRLF differences', () => {
    const r = getFormChanges(base, { ...base, prepTimeMinutes: undefined, instructions: 'boil' })
    expect(r.map(c => c.key)).toEqual(['prepTimeMinutes'])
    expect(getFormChanges({ ...base, instructions: 'a\nb' }, { ...base, instructions: 'a\r\nb' })).toEqual([])
  })
})
