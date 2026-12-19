/**
 * Strips leading step markers ("1.", "1)", "Step 1:", "•", "-", "▢" ...) from recipe
 * instruction steps. Conservative: a bare number is only a marker when followed by
 * `.`/`)`/`:` + whitespace, or preceded by "Step". "2 eggs", "350°F", "1/2 cup" are kept.
 * Section headers (`*Header*`) are left untouched.
 * Bold lead-ins are normalized to the canonical closed form `*Lead-in:* body`
 * (`*Lead-in: body` and `**Lead-in:** body` are converted). `*Lead-in:* body` is a normal
 * step with a bold lead-in, NOT a header; a header is `*text*` or a short unclosed line without body.
 * NOTE: mirrored in frontend/src/utils/instructionNormalizer.ts - keep both in sync.
 */
const CLOSED_HEADER = /^\*[^*]+\*$/
const LEAD_UNCLOSED = /^\*(?!\s)([^*\n:]{1,80}:)[ \t]+(\S[^*]*)$/
const LEAD_DOUBLE = /^\*\*(?!\s)([^*\n]{1,80}?)\*\*[ \t]*(\S[\s\S]*)$/
const LEAD_CLOSED = /^\*([^*\n]+?)\*[ \t]*(\S[\s\S]*)$/
const SHORT_UNCLOSED_MAX = 60

/** True for `*Header*` or a short unclosed `*Header` line with no sentence body (also `* Header`). */
export function isHeaderStep(step: string): boolean {
  const t = step.trim()
  if (CLOSED_HEADER.test(t)) return true
  return /^\*[^*\n]+$/.test(t) && t.length <= SHORT_UNCLOSED_MAX && !LEAD_UNCLOSED.test(t) && !/[.!?]\s+\S/.test(t)
}

/** `*Lead: body` / `**Lead:** body` -> `*Lead:* body`. Anything else is returned unchanged. */
export function normalizeLeadIn(step: string): string {
  const t = step.trim()
  const m = t.match(LEAD_UNCLOSED) || t.match(LEAD_DOUBLE)
  return m ? `*${m[1].trim()}* ${m[2].trim()}` : step
}

/** Splits a step with a bold lead-in; null for plain steps and pure headers. */
export function splitLeadIn(step: string): { lead: string; body: string } | null {
  const m = normalizeLeadIn(step).trim().match(LEAD_CLOSED)
  return m ? { lead: m[1].trim(), body: m[2].trim() } : null
}
const BULLET = /^[•▢□☐▪●◦‣·\-–—*]\s+/
const STEP_WORD = /^step\s*\d{1,3}\s*[:.)\-–—]?\s+/i
const NUM_PUNCT = /^\(?\d{1,3}\s*[.):]\s+/
const NUM_DASH = /^\d{1,3}\s+[-–—]\s+(?!\d)/
const CIRCLED = /^[①-⑳]\s*/
const PATTERNS = [BULLET, STEP_WORD, NUM_PUNCT, NUM_DASH, CIRCLED]

export function stripStepMarker(step: string): string {
  const original = step.trim()
  if (isHeaderStep(original)) return original
  let current = original
  for (let i = 0; i < 3; i++) {
    const next = PATTERNS.reduce((s, p) => (s === current ? s.replace(p, '') : s), current).trim()
    if (next === current || next === '') break
    current = next
  }
  return normalizeLeadIn(current)
}

export function normalizeInstructions(steps: string[]): string[] {
  return steps.map((s) => (typeof s === 'string' ? stripStepMarker(s) : s))
}
