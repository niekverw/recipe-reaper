import type { CategoryId, IngredientMapping } from './types'
import englishData from './data/ingredients.json'
import nlData from './data/locales/nl.json'
import deData from './data/locales/de.json'
import frData from './data/locales/fr.json'
import esData from './data/locales/es.json'
import itData from './data/locales/it.json'

/** Language codes with built-in ingredient data. */
export const SUPPORTED_LANGUAGES = ['en', 'nl', 'de', 'fr', 'es', 'it'] as const

/** One of {@link SUPPORTED_LANGUAGES}. */
export type IngredientLanguage = typeof SUPPORTED_LANGUAGES[number]

/** Words that mark how an ingredient is preserved/sold ("canned", "frozen", "dried", "fresh"). */
export type LanguagePatterns = Partial<Record<CategoryId, string[]>>

export interface LanguageData {
  mappings: IngredientMapping[]
  patterns: LanguagePatterns
  /** Pattern words may also start/end a longer word (Dutch/German compounds). */
  compounds: boolean
  /** Generate singular/plural variants with `pluralize` (English only). */
  pluralize: boolean
}

interface LocaleFile {
  language: string
  patterns: LanguagePatterns
  ingredients: unknown
}

const ENGLISH_PATTERNS: LanguagePatterns = {
  CANNED_JARRED: ['can', 'canned', 'tinned', 'cans', 'jar', 'jarred'],
  FROZEN: ['frozen', 'freeze'],
  PANTRY: ['dried', 'powder'],
  SPICES_HERBS: ['ground'],
  PRODUCE: ['fresh']
}

const locales: Record<Exclude<IngredientLanguage, 'en'>, LocaleFile> = {
  nl: nlData as LocaleFile,
  de: deData as LocaleFile,
  fr: frData as LocaleFile,
  es: esData as LocaleFile,
  it: itData as LocaleFile
}

/** Category of each pattern group and the confidence of a match. */
export const PATTERN_CONFIDENCE: Partial<Record<CategoryId, number>> = {
  CANNED_JARRED: 0.8,
  FROZEN: 0.9,
  PANTRY: 0.7,
  SPICES_HERBS: 0.7,
  PRODUCE: 0.6
}

export function isSupportedLanguage(language: unknown): language is IngredientLanguage {
  return typeof language === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(language)
}

/**
 * Maps a loose language tag (`'NL'`, `'nl-BE'`, `'de_DE'`) to a supported
 * language code, or `null` when there is no built-in data for it.
 */
export function resolveLanguage(language: unknown): IngredientLanguage | null {
  if (typeof language !== 'string') return null
  const code = language.trim().toLowerCase().split(/[-_]/)[0]
  return isSupportedLanguage(code) ? code : null
}

const cache = new Map<IngredientLanguage, LanguageData>()

function freezeMappings(mappings: IngredientMapping[]): readonly IngredientMapping[] {
  return Object.freeze(mappings.map(mapping => {
    Object.freeze(mapping.keywords)
    if (mapping.excludeKeywords) Object.freeze(mapping.excludeKeywords)
    if (mapping.weakKeywords) Object.freeze(mapping.weakKeywords)
    return Object.freeze(mapping)
  }))
}

export function getLanguageData(language: IngredientLanguage): LanguageData {
  let data = cache.get(language)
  if (!data) {
    const isEnglish = language === 'en'
    const locale = isEnglish ? null : locales[language as Exclude<IngredientLanguage, 'en'>]
    data = {
      mappings: freezeMappings((isEnglish ? englishData : locale!.ingredients) as IngredientMapping[]) as IngredientMapping[],
      patterns: isEnglish ? ENGLISH_PATTERNS : locale!.patterns,
      compounds: language === 'nl' || language === 'de',
      pluralize: isEnglish
    }
    cache.set(language, data)
  }
  return data
}
