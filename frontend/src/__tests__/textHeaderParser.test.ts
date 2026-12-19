import { describe, it, expect } from 'vitest'
import { TextHeaderParser } from '../utils/textHeaderParser'

describe('TextHeaderParser.isPureHeader', () => {
  it.each([
    ['*Header*', true],
    ['*Mixing the Granola', true],
    ['*Prepare Stock and Tomatoes: Adjust oven rack to middle position.', false],
    ['*Lead-in:* body', false],
    ['Plain', false],
  ])('%j -> %s', (input, expected) => expect(TextHeaderParser.isPureHeader(input)).toBe(expected))
})
