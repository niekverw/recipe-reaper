import { TagHelper } from '../utils/tagHelper'

describe('TagHelper', () => {
  describe('normalizeTag', () => {
    it('should lowercase and collapse whitespace', () => {
      expect(TagHelper.normalizeTag('italian cuisine')).toBe('italian cuisine')
      expect(TagHelper.normalizeTag('VEGETARIAN')).toBe('vegetarian')
      expect(TagHelper.normalizeTag('quick-meals')).toBe('quick-meals')
      expect(TagHelper.normalizeTag('30 minute meals')).toBe('30 minute meals')
    })

    it('should handle single words', () => {
      expect(TagHelper.normalizeTag('dessert')).toBe('dessert')
      expect(TagHelper.normalizeTag('BREAKFAST')).toBe('breakfast')
    })

    it('should trim whitespace', () => {
      expect(TagHelper.normalizeTag('  spicy   ')).toBe('spicy')
      expect(TagHelper.normalizeTag('  comfort food  ')).toBe('comfort food')
    })

    it('should handle empty or invalid input', () => {
      expect(TagHelper.normalizeTag('')).toBe('')
      expect(TagHelper.normalizeTag('   ')).toBe('')
      expect(TagHelper.normalizeTag(null as any)).toBe('')
      expect(TagHelper.normalizeTag(undefined as any)).toBe('')
    })
  })

  describe('normalizeTags', () => {
    it('should normalize multiple tags', () => {
      const input = ['italian cuisine', 'VEGETARIAN', 'quick meals']
      const expected = ['italian cuisine', 'vegetarian', 'quick meals']
      expect(TagHelper.normalizeTags(input)).toEqual(expected)
    })

    it('should remove duplicates', () => {
      const input = ['italian', 'ITALIAN', 'Italian', 'vegetarian']
      const expected = ['italian', 'vegetarian']
      expect(TagHelper.normalizeTags(input)).toEqual(expected)
    })

    it('should filter out empty tags', () => {
      const input = ['italian', '', '  ', 'vegetarian']
      const expected = ['italian', 'vegetarian']
      expect(TagHelper.normalizeTags(input)).toEqual(expected)
    })

    it('should handle invalid input', () => {
      expect(TagHelper.normalizeTags(null as any)).toEqual([])
      expect(TagHelper.normalizeTags(undefined as any)).toEqual([])
      expect(TagHelper.normalizeTags([])).toEqual([])
    })
  })

  describe('isValidTag', () => {
    it('should validate normal tags', () => {
      expect(TagHelper.isValidTag('Italian')).toBe(true)
      expect(TagHelper.isValidTag('Quick Meals')).toBe(true)
      expect(TagHelper.isValidTag('30 Minute')).toBe(true)
    })

    it('should reject empty or whitespace tags', () => {
      expect(TagHelper.isValidTag('')).toBe(false)
      expect(TagHelper.isValidTag('   ')).toBe(false)
      expect(TagHelper.isValidTag(null as any)).toBe(false)
      expect(TagHelper.isValidTag(undefined as any)).toBe(false)
    })

    it('should reject tags that are too long', () => {
      const longTag = 'a'.repeat(51)
      expect(TagHelper.isValidTag(longTag)).toBe(false)
    })

    it('should reject tags with special characters', () => {
      expect(TagHelper.isValidTag('tag<script>')).toBe(false)
      expect(TagHelper.isValidTag('tag{}')).toBe(false)
      expect(TagHelper.isValidTag('tag[]')).toBe(false)
      expect(TagHelper.isValidTag('tag\\')).toBe(false)
    })
  })
})