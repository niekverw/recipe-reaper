import { normalizeInstructions, isHeaderStep } from './instructionNormalizer'

/**
 * Shared cleanup for recipe fields on import/save. Used by the controllers/model and by
 * backend/scripts/normalize-instructions.ts (existing data), so both stay identical.
 */

/** Strip a trailing " Recipe"/" Recipes" word ("The Best Bolognese Recipe" -> "The Best Bolognese"). */
export function cleanTitle(name: string): string {
  if (typeof name !== 'string') return name
  const trimmed = name.trim()
  const stripped = trimmed.replace(/\s+recipes?$/i, '').trim()
  return stripped ? stripped : trimmed
}

const TRACKING_PARAM = /^(utm_.*|fbclid|gclid|mc_cid|mc_eid)$/i

/** Remove tracking query params, keeping all other params (and their original encoding) untouched. */
export function cleanSourceUrl(url: string): string {
  if (typeof url !== 'string') return url
  const hashAt = url.indexOf('#')
  const hash = hashAt >= 0 ? url.slice(hashAt) : ''
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url
  const qAt = base.indexOf('?')
  if (qAt < 0) return url
  const kept = base
    .slice(qAt + 1)
    .split('&')
    .filter((pair) => pair !== '' && !TRACKING_PARAM.test(decodeKey(pair.split('=')[0])))
  return base.slice(0, qAt) + (kept.length ? `?${kept.join('&')}` : '') + hash
}

function decodeKey(key: string): string {
  try { return decodeURIComponent(key) } catch { return key }
}

/**
 * Normalize markdown-ish description formatting to the app's format (idempotent):
 * `* item` / `• item` -> `- item`; `**X**` -> `*X*`; `**X**:` / `*X*:` at line start -> `*X:*` lead-in.
 * MIRROR NOTE: the frontend renderer (textHeaderParser.ts) also tolerates the un-normalized forms for old data.
 */
function normalizeDescriptionMarkup(text: string): string {
  const lines = text.split('\n')
  const isStarBullet = (l: string | undefined) => !!l && /^[ \t]*\*[ \t]+\S/.test(l)
  const out = lines.map((line, i) => {
    let l = line
    const bullet = l.match(/^([ \t]*)([*•])[ \t]+(\S.*)$/)
    if (bullet) {
      const body = bullet[3]
      const neighbour = isStarBullet(lines[i - 1]) || isStarBullet(lines[i + 1])
      const headerLike = bullet[2] === '*' && !neighbour && isHeaderStep(`*${body}`)
      if (!headerLike && !(bullet[2] === '*' && /^\*[^*]/.test(body) && /\*$/.test(body) && !neighbour)) {
        l = `${bullet[1]}- ${body}`
      }
    }
    l = l.replace(/\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*/g, '*$1*')
    l = l.replace(/^([ \t]*(?:- )?)\*(?=\S)([^*\n:]{1,80}?)\*:[ \t]+(?=\S)/, '$1*$2:* ')
    return l
  })
  return out.join('\n')
}

/** Remove a content-free leading `*Description*` header line and normalize markdown-ish markup. */
export function cleanDescription(description: string): string {
  if (typeof description !== 'string') return description
  const stripped = description.replace(/^\s*\*description\*[ \t]*(?:\r?\n|$)/i, '').trim()
  if (!stripped) return description
  return normalizeDescriptionMarkup(stripped)
}

/**
 * REPORT-ONLY heuristic: does a description seem to contain instruction text?
 * Returns the suspicious snippet or null.
 */
export function findInstructionLeak(description: string): string | null {
  if (typeof description !== 'string') return null
  const m =
    description.match(/\*[^*\n]{0,60}(?:preparation|instructions?|directions?|method|assembly|steps?)[^*\n]{0,60}\*?/i) ||
    description.match(/^[ \t]*(?:\d{1,2}[.)]|step\s*\d+)\s+\S.*$/im)
  if (!m) return null
  const at = m.index ?? 0
  return description.slice(at, at + 140).replace(/\n/g, ' ⏎ ')
}

/** Cleanup for freshly imported (AI/scraped) recipe data: title suffix, description header, step formats. */
export function cleanImportedRecipe<T extends { name?: string; description?: string; instructions?: string[] }>(data: T): T {
  if (typeof data.name === 'string') data.name = cleanTitle(data.name)
  if (typeof data.description === 'string') data.description = cleanDescription(data.description)
  if (Array.isArray(data.instructions)) data.instructions = normalizeInstructions(data.instructions)
  return data
}
