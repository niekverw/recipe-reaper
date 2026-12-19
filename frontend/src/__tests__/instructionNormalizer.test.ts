import { describe, it, expect } from 'vitest'
import { stripStepMarker, normalizeInstructions, isHeaderStep, splitLeadIn } from '../utils/instructionNormalizer'

describe('stripStepMarker', () => {
  it.each([
    ['1. Preheat oven', 'Preheat oven'],
    ['12. Serve', 'Serve'],
    ['1) Mix', 'Mix'],
    ['(2) Mix', 'Mix'],
    ['3: Stir', 'Stir'],
    ['1 - Chop onions', 'Chop onions'],
    ['Step 1: Chop', 'Chop'],
    ['STEP 2 Chop', 'Chop'],
    ['step 3. Chop', 'Chop'],
    ['• Mix well', 'Mix well'],
    ['- Mix well', 'Mix well'],
    ['▢ Mix well', 'Mix well'],
    ['• 1. Mix well', 'Mix well'],
    ['  4.   Bake  ', 'Bake'],
  ])('strips %j', (input, out) => expect(stripStepMarker(input)).toBe(out))

  it.each([
    '2 eggs, beaten',
    '350°F oven: preheat',
    '1/2 cup sugar, sifted',
    '1.5 cups flour',
    '2.5 lb potatoes',
    '1 - 2 tbsp butter',
    '12 oz. butter, melted',
    'Steps to follow: mix',
    'Stepping aside, mix',
    '-5 degrees',
    '*Dry the Bread*',
    '* Mix well (ambiguous with unclosed header: left alone)',
    '*Dry the Bread*',
    '1.',
    'Do ahead: dressing can be baked',
  ])('keeps %j', (input) => expect(stripStepMarker(input)).toBe(input))

  it('normalizes arrays', () => {
    expect(normalizeInstructions(['*Hdr*', '1. A', 'B'])).toEqual(['*Hdr*', 'A', 'B'])
  })
})

describe('bold lead-ins', () => {
  it.each([
    ['*Prepare Stock and Tomatoes: Adjust oven rack.', '*Prepare Stock and Tomatoes:* Adjust oven rack.'],
    ['*Lead-in:* body text', '*Lead-in:* body text'],
    ['**Lead-in:** body text', '*Lead-in:* body text'],
    ['1. *Brown Meats: Heat oil.', '*Brown Meats:* Heat oil.'],
  ])('canonicalizes %j', (input, out) => expect(stripStepMarker(input)).toBe(out))

  it.each([
    ['*Tagliatelle (noodles):', true],
    ['*Mixing the Granola', true],
    ['*Header*', true],
    ['* Mix well', true],
    ['*Prepare Stock: Adjust oven rack.', false],
    ['*Lead-in:* body text', false],
    ['*Mix everything. Then bake until golden brown and set', false],
  ])('isHeaderStep(%j) = %s', (input, expected) => expect(isHeaderStep(input)).toBe(expected))

  it('splitLeadIn separates lead and body', () => {
    expect(splitLeadIn('*Prepare Stock: Adjust oven')).toEqual({ lead: 'Prepare Stock:', body: 'Adjust oven' })
    expect(splitLeadIn('**Lead:** body')).toEqual({ lead: 'Lead:', body: 'body' })
    expect(splitLeadIn('*Header*')).toBeNull()
    expect(splitLeadIn('Plain step')).toBeNull()
  })
})
