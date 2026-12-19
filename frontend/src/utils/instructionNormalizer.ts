/**
 * Strips leading step markers ("1.", "1)", "Step 1:", "•", "-", "▢" ...) from recipe
 * instruction steps. Conservative: a bare number is only a marker when followed by
 * `.`/`)`/`:` + whitespace, or preceded by "Step". "2 eggs", "350°F", "1/2 cup" are kept.
 * Section headers (`*Header*`) are left untouched.
 * NOTE: mirrored in frontend/src/utils/instructionNormalizer.ts - keep both in sync.
 */
const HEADER = /^\*[^*]+\*?$/
const BULLET = /^[•▢□☐▪●◦‣·\-–—*]\s+/
const STEP_WORD = /^step\s*\d{1,3}\s*[:.)\-–—]?\s+/i
const NUM_PUNCT = /^\(?\d{1,3}\s*[.):]\s+/
const NUM_DASH = /^\d{1,3}\s+[-–—]\s+(?!\d)/
const CIRCLED = /^[①-⑳]\s*/
const PATTERNS = [BULLET, STEP_WORD, NUM_PUNCT, NUM_DASH, CIRCLED]

export function stripStepMarker(step: string): string {
  const original = step.trim()
  if (HEADER.test(original)) return original
  let current = original
  for (let i = 0; i < 3; i++) {
    const next = PATTERNS.reduce((s, p) => (s === current ? s.replace(p, '') : s), current).trim()
    if (next === current || next === '') break
    current = next
  }
  return current
}

export function normalizeInstructions(steps: string[]): string[] {
  return steps.map((s) => (typeof s === 'string' ? stripStepMarker(s) : s))
}
