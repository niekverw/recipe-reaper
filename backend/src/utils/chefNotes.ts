/**
 * Chef's notes (AI recipe enhancement) schema v2: sanitizer + legacy normalizer.
 * NOTE: mirrored in frontend/src/utils/chefNotes.ts - keep both in sync.
 */
export interface ChefNotesSubstitution { ingredient: string; swap: string; effect: string }
export interface ChefNotesTroubleshooting { problem: string; fix: string }

export interface ChefNotes {
  v: 2
  keyTips: string[]
  substitutions: ChefNotesSubstitution[]
  variations: string[]
  troubleshooting: ChefNotesTroubleshooting[]
  makeAhead: string
  storage: string
  serving: string[]
  background: string
  generatedAt?: string
}

const MAX_ITEMS = 8

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, MAX_ITEMS) : []
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null

/** Strict coercion of a v2-shaped object: known keys only, correct types, trimmed. */
export function sanitizeChefNotes(raw: unknown, generatedAt?: string): ChefNotes {
  const r = obj(raw) ?? {}
  const substitutions: ChefNotesSubstitution[] = []
  for (const item of Array.isArray(r.substitutions) ? r.substitutions : []) {
    const o = obj(item)
    if (!o) continue
    const ingredient = str(o.ingredient)
    const swap = str(o.swap)
    if (ingredient && swap) substitutions.push({ ingredient, swap, effect: str(o.effect) })
  }
  const troubleshooting: ChefNotesTroubleshooting[] = []
  for (const item of Array.isArray(r.troubleshooting) ? r.troubleshooting : []) {
    const o = obj(item)
    if (!o) continue
    const problem = str(o.problem)
    if (problem) troubleshooting.push({ problem, fix: str(o.fix) })
  }
  const stamp = generatedAt ?? (typeof r.generatedAt === 'string' && r.generatedAt ? r.generatedAt : undefined)
  return {
    v: 2,
    keyTips: strList(r.keyTips),
    substitutions: substitutions.slice(0, MAX_ITEMS),
    variations: strList(r.variations),
    troubleshooting: troubleshooting.slice(0, MAX_ITEMS),
    makeAhead: str(r.makeAhead),
    storage: str(r.storage),
    serving: strList(r.serving),
    background: str(r.background),
    ...(stamp ? { generatedAt: stamp } : {})
  }
}

/** Splits legacy "Issue: fix" strings. Without a colon the whole text becomes the problem. */
function legacyTroubleshooting(v: unknown): ChefNotesTroubleshooting[] {
  return strList(v).map((s) => {
    const i = s.indexOf(':')
    return i > 0 && i < s.length - 1
      ? { problem: s.slice(0, i).trim(), fix: s.slice(i + 1).trim() }
      : { problem: s, fix: '' }
  })
}

/** Accepts v2 or legacy (cookingTips/traditionalNotes/...) notes and returns v2; null if not an object. */
export function normalizeChefNotes(raw: unknown): ChefNotes | null {
  const r = obj(raw)
  if (!r) return null
  if (r.v === 2) return sanitizeChefNotes(r)
  return sanitizeChefNotes({
    keyTips: r.cookingTips,
    variations: r.modernVariations,
    troubleshooting: legacyTroubleshooting(r.troubleshooting),
    serving: r.servingSuggestions,
    storage: r.storageNotes,
    background: r.traditionalNotes
  })
}

/** For stored strings: returns normalized v2 JSON; unparseable input is returned unchanged. */
export function normalizeStoredChefNotes(stored: string): string {
  try {
    const n = normalizeChefNotes(JSON.parse(stored))
    return n ? JSON.stringify(n) : stored
  } catch {
    return stored
  }
}
