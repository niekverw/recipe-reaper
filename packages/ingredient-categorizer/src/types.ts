import type { IngredientLanguage } from './languages'

/**
 * Identifier of a built-in grocery category.
 */
export type CategoryId =
  | 'PRODUCE'
  | 'MEAT_SEAFOOD'
  | 'DAIRY_EGGS'
  | 'PANTRY'
  | 'SPICES_HERBS'
  | 'BAKING'
  | 'BREAKFAST_SPREADS'
  | 'WORLD_FOODS'
  | 'CANNED_JARRED'
  | 'FROZEN'
  | 'BAKERY'
  | 'GRAINS_PASTA'
  | 'SNACKS_BEVERAGES'
  | 'OTHER'

/**
 * A grocery category (shopping list section). Instances are frozen.
 */
export interface IngredientCategory {
  /** Stable category identifier, e.g. `'PRODUCE'`. */
  readonly id: CategoryId
  /** Human readable name, e.g. `'Produce'`. */
  readonly name: string
  /** Emoji used to decorate the category. */
  readonly emoji: string
  /** Position of the category in a typical store walk (1 = first). */
  readonly sortOrder: number
}

/**
 * The result of categorizing one ingredient line.
 */
export interface CategorizedIngredient {
  /** The input text, trimmed. */
  originalText: string
  /** Normalized, user-friendly name, e.g. `'Tomatoes'`. */
  displayName: string
  /** The matched category (a shared, frozen object). */
  category: IngredientCategory
  /** Confidence between 0 and 1. See the README for the values. */
  confidence: number
}

/**
 * One ingredient definition: a display name, a category and the keywords
 * that identify it.
 */
export interface IngredientMapping {
  /** Name shown to the user when this mapping matches. */
  displayName: string
  /** Category id. Must be one of the built-in {@link CategoryId} values. */
  category: CategoryId
  /** Keywords (matched case-insensitively, singular and plural forms are generated). */
  keywords: string[]
  /** If any of these words appears in the text, this mapping is ignored. */
  excludeKeywords?: string[]
  /**
   * Ambiguous keywords (e.g. Dutch `gehakt`, "minced meat" but also "chopped").
   * They match whole words only and lose against any other entry that matches
   * earlier in the line without a digit in between ("chocolade, grof gehakt").
   */
  weakKeywords?: string[]
  /**
   * Only for `PRODUCE` entries that also exist dried or ground (herbs, ginger,
   * garlic, onion, chilies): the category used when the line says "dried" or
   * "powder" (default `PANTRY`). "dried basil" is `SPICES_HERBS` while "dried
   * mushrooms" stays `PANTRY`. "Ground" words always give `SPICES_HERBS`.
   */
  driedCategory?: CategoryId
  /**
   * Only for `GRAINS_PASTA` entries that are legumes (lentils, chickpeas, dried
   * beans): a can or jar word ("1 can chickpeas") moves them to `CANNED_JARRED`.
   * Pasta and rice are never moved.
   */
  legume?: boolean
}

/**
 * Options for {@link IngredientCategorizer}.
 */
export interface IngredientCategorizerOptions {
  /**
   * Language of the built-in data and pattern words: `'en'` (default), `'nl'`,
   * `'de'`, `'fr'`, `'es'` or `'it'`. Unsupported codes throw a `RangeError`.
   * Combines with `mappings` (which replaces the language's data) and
   * `extendMappings` (which adds to it).
   */
  language?: IngredientLanguage
  /** Replaces the built-in mapping list entirely. */
  mappings?: IngredientMapping[]
  /**
   * Added to the base list (the built-in data, or `mappings` when given).
   * Their keywords (case-insensitive, with generated singular/plural forms)
   * override the same keywords in the base list, so these entries win for
   * those keywords regardless of category. Base entries with a longer, more
   * specific matching keyword can still win.
   */
  extendMappings?: IngredientMapping[]
}

export type NormalizedMapping = IngredientMapping & {
  normalizedKeywords: string[]
  variantSet: Set<string>
  variants: VariantInfo[]
  excludeValues: string[]
  categorySortOrder: number
}

export type VariantInfo = {
  value: string
  tokens: string[]
  wordCount: number
  charCount: number
  /** Ambiguous keyword from `weakKeywords`: whole-word matches only, can lose to an earlier match of another entry. */
  weak?: boolean
}

export type MatchType = 'EXACT' | 'WHOLE_WORD' | 'PARTIAL'

export type PatternMatch = {
  category: CategoryId
  confidence: number
  keywords: string[]
  boost: number
}
