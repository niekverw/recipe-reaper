import { describe, it, expect } from 'vitest'
import { isValidEmail, validateUsernameFormat } from '../utils/validation'

describe('validation', () => {
  it('accepts anything shaped like x@y up to 320 chars, like the backend', () => {
    expect(isValidEmail('a@b')).toBe(true)
    expect(isValidEmail('a@b.co')).toBe(true)
    expect(isValidEmail('nope')).toBe(false)
    expect(isValidEmail('a b@c.co')).toBe(false)
    expect(isValidEmail(`${'a'.repeat(320)}@b.co`)).toBe(false)
  })

  it('validates username format', () => {
    expect(validateUsernameFormat('')).toMatch(/required/)
    expect(validateUsernameFormat('ab')).toBe('Username must be 3 to 24 characters')
    expect(validateUsernameFormat('bad name')).toMatch(/^Use only lowercase/)
    expect(validateUsernameFormat('good_name')).toBeNull()
  })
})
