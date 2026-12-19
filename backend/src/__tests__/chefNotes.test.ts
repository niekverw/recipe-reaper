import { normalizeChefNotes, normalizeStoredChefNotes } from '../utils/chefNotes'
import { getRecipeEnhancementPrompt } from '../config/prompts'

describe('chefNotes normalizer', () => {
  const legacy = {
    cookingTips: ['Tip one', ' Tip two '],
    traditionalNotes: 'Old dish',
    modernVariations: ['Twist: add chili'],
    troubleshooting: ['Dry meat: lower the heat', 'No colon here'],
    servingSuggestions: ['Rice'],
    storageNotes: 'Keeps 3 days'
  }

  it('converts the legacy shape', () => {
    expect(normalizeChefNotes(legacy)).toEqual({
      v: 2,
      keyTips: ['Tip one', 'Tip two'],
      substitutions: [],
      variations: ['Twist: add chili'],
      troubleshooting: [{ problem: 'Dry meat', fix: 'lower the heat' }, { problem: 'No colon here', fix: '' }],
      makeAhead: '',
      storage: 'Keeps 3 days',
      serving: ['Rice'],
      background: 'Old dish'
    })
  })

  it('is idempotent on v2 and keeps generatedAt', () => {
    const once = normalizeChefNotes({ ...legacy, v: undefined })!
    const v2 = { ...once, generatedAt: '2026-01-01T00:00:00.000Z' }
    expect(normalizeChefNotes(v2)).toEqual(v2)
    expect(normalizeChefNotes(normalizeChefNotes(legacy))).toEqual(once)
  })

  it('normalizes stored strings and leaves garbage untouched', () => {
    expect(JSON.parse(normalizeStoredChefNotes(JSON.stringify(legacy))).v).toBe(2)
    expect(normalizeStoredChefNotes('not json')).toBe('not json')
    expect(normalizeStoredChefNotes('[1]')).toBe('[1]')
  })
})

describe('enhancement prompt', () => {
  it('has one language instruction and no placeholder left', () => {
    const p = getRecipeEnhancementPrompt('nl')
    expect(p).not.toContain('{language_instruction}')
    expect(p.match(/ISO 639-1 code: nl/g)).toHaveLength(1)
    expect(p).toContain('"keyTips"')
    expect(p).not.toContain('traditionalNotes')
  })

  it('gives background its own length rule, excluded from the generic ~80-word limit', () => {
    const p = getRecipeEnhancementPrompt('en')
    expect(p).toContain('EXCEPT "background"')
    expect(p).toMatch(/background: one solid paragraph of about 60-110 words/)
  })
})
