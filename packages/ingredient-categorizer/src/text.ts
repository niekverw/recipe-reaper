/**
 * Text helpers: diacritic folding and Unicode-aware whole-word search.
 *
 * JS `\b` only knows ASCII word characters, so "café" or "jamón" would never
 * match as whole words. These helpers check the neighbouring characters with
 * `\p{L}` / `\p{N}` instead (no lookbehind, so they also work in older Safari).
 */

const NON_ASCII = /[^\x00-\x7f]/
const COMBINING_MARKS = /\p{M}/gu
const WORD_CHAR = /[\p{L}\p{N}]/u
const TOKEN = /[\p{L}\p{N}]+/gu

const SPECIAL_LETTERS: Record<string, string> = {
  'œ': 'oe',
  'æ': 'ae',
  'ß': 'ss',
  'ø': 'o',
  'đ': 'd',
  'ł': 'l',
  '’': "'",
  '‘': "'",
  '´': "'",
  '`': "'"
}

const foldCache = new Map<string, string>()

function foldChar(char: string): string {
  const cached = foldCache.get(char)
  if (cached !== undefined) return cached
  const folded = foldCharUncached(char)
  foldCache.set(char, folded)
  return folded
}

function foldCharUncached(char: string): string {
  const lower = char.toLowerCase().normalize('NFD').replace(COMBINING_MARKS, '')
  let out = ''
  for (const c of lower) out += SPECIAL_LETTERS[c] ?? c
  return out
}

/**
 * Lowercases and strips diacritics: `Crème Fraîche` → `creme fraiche`,
 * `Straße` → `strasse`, `œuf` → `oeuf`, typographic apostrophes → `'`.
 */
export function foldText(text: string): string {
  if (!NON_ASCII.test(text)) return text.toLowerCase()
  let out = ''
  for (const char of text) out += foldChar(char)
  return out
}

/**
 * Like {@link foldText}, plus for every UTF-16 unit of the folded text the
 * `[start, end)` range of the original character it came from.
 */
export function foldWithMap(text: string): { folded: string, starts: number[], ends: number[] } {
  let folded = ''
  const starts: number[] = []
  const ends: number[] = []
  let index = 0
  for (const char of text) {
    const piece = foldChar(char)
    for (let i = 0; i < piece.length; i++) {
      starts.push(index)
      ends.push(index + char.length)
    }
    folded += piece
    index += char.length
  }
  return { folded, starts, ends }
}

export function isWordCharBefore(text: string, index: number): boolean {
  if (index <= 0) return false
  const code = text.charCodeAt(index - 1)
  const start = code >= 0xdc00 && code <= 0xdfff && index >= 2 ? index - 2 : index - 1
  return WORD_CHAR.test(text.slice(start, index))
}

function isWordCharAt(text: string, index: number): boolean {
  if (index >= text.length) return false
  const code = text.codePointAt(index) as number
  return WORD_CHAR.test(String.fromCodePoint(code))
}

/** All `[start, end)` ranges where `value` occurs delimited by non-letter/digit characters. */
export function findWholeWordRanges(text: string, value: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  if (!value) return ranges
  let from = 0
  for (;;) {
    const index = text.indexOf(value, from)
    if (index === -1) break
    const end = index + value.length
    if (!isWordCharBefore(text, index) && !isWordCharAt(text, end)) ranges.push([index, end])
    from = index + 1
  }
  return ranges
}

/** Index of the first whole-word occurrence of `value`, or -1. */
export function findWholeWordIndex(text: string, value: string): number {
  if (!value) return -1
  let from = 0
  for (;;) {
    const index = text.indexOf(value, from)
    if (index === -1) return -1
    if (!isWordCharBefore(text, index) && !isWordCharAt(text, index + value.length)) return index
    from = index + 1
  }
}

/**
 * Ranges where `value` forms the start or the end of a longer word
 * (`diepvries` in `diepvriesgarnalen`, `gedroogde` in `zongedroogde`).
 */
export function findCompoundRanges(text: string, value: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  TOKEN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = TOKEN.exec(text)) !== null) {
    const token = match[0]
    if (token.length <= value.length) continue
    if (token.startsWith(value)) ranges.push([match.index, match.index + value.length])
    else if (token.endsWith(value)) ranges.push([match.index + token.length - value.length, match.index + token.length])
  }
  return ranges
}
