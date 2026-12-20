/**
 * Identifier of a built-in grocery category.
 */
export type CategoryId =
  | 'PRODUCE'
  | 'MEAT_SEAFOOD'
  | 'DAIRY_EGGS'
  | 'PANTRY'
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
}

/**
 * Options for {@link IngredientCategorizer}.
 */
export interface IngredientCategorizerOptions {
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
  excludeRegexes: RegExp[]
  categorySortOrder: number
}

export type VariantInfo = {
  value: string
  tokens: string[]
  wordCount: number
  charCount: number
  useRegex: boolean
  boundaryRegex?: RegExp
}

export type MatchType = 'EXACT' | 'WHOLE_WORD' | 'PARTIAL'

export type PatternMatch = {
  category: CategoryId
  confidence: number
  keywords: string[]
  boost: number
}
