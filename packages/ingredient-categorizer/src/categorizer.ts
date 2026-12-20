import pluralize from 'pluralize'
import { INGREDIENT_CATEGORIES } from './categories'
import ingredientMappingsData from './data/ingredients.json'
import type {
  CategoryId,
  IngredientCategorizerOptions,
  IngredientCategory,
  CategorizedIngredient,
  IngredientMapping,
  NormalizedMapping,
  VariantInfo,
  MatchType,
  PatternMatch
} from './types'

const hasOwn = (obj: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key)

function isCategoryId(id: unknown): id is CategoryId {
  return typeof id === 'string' && hasOwn(INGREDIENT_CATEGORIES, id)
}

function validateMappings(mappings: unknown, optionName: string): asserts mappings is IngredientMapping[] {
  if (!Array.isArray(mappings)) {
    throw new TypeError(`IngredientCategorizer: "${optionName}" must be an array`)
  }
  mappings.forEach((mapping, index) => {
    const where = `${optionName}[${index}]`
    if (!mapping || typeof mapping !== 'object') {
      throw new TypeError(`IngredientCategorizer: ${where} must be an object`)
    }
    if (typeof mapping.displayName !== 'string' || !mapping.displayName.trim()) {
      throw new TypeError(`IngredientCategorizer: ${where}.displayName must be a non-empty string`)
    }
    if (!isCategoryId(mapping.category)) {
      throw new RangeError(
        `IngredientCategorizer: ${where} ("${mapping.displayName}") has unknown category ${JSON.stringify(mapping.category)}. ` +
        `Valid categories: ${Object.keys(INGREDIENT_CATEGORIES).join(', ')}`
      )
    }
    if (!Array.isArray(mapping.keywords) || mapping.keywords.some((k: unknown) => typeof k !== 'string')) {
      throw new TypeError(`IngredientCategorizer: ${where}.keywords must be an array of strings`)
    }
    if (mapping.excludeKeywords !== undefined &&
        (!Array.isArray(mapping.excludeKeywords) || mapping.excludeKeywords.some((k: unknown) => typeof k !== 'string'))) {
      throw new TypeError(`IngredientCategorizer: ${where}.excludeKeywords must be an array of strings`)
    }
  })
}

function cloneMapping(mapping: IngredientMapping): IngredientMapping {
  return {
    displayName: mapping.displayName,
    category: mapping.category,
    keywords: [...mapping.keywords],
    ...(mapping.excludeKeywords ? { excludeKeywords: [...mapping.excludeKeywords] } : {})
  }
}

// The JSON import is typed as `category: string`; the data is checked by tests/data-integrity.test.ts.
const BUILT_IN_MAPPINGS = ingredientMappingsData as IngredientMapping[]

/**
 * The built-in English ingredient mappings (deeply frozen). Read-only; use
 * `extendMappings` or `mappings` to customize.
 */
export const DEFAULT_INGREDIENT_MAPPINGS: readonly IngredientMapping[] = Object.freeze(
  BUILT_IN_MAPPINGS.map(mapping => {
    Object.freeze(mapping.keywords)
    if (mapping.excludeKeywords) Object.freeze(mapping.excludeKeywords)
    return Object.freeze(mapping)
  })
)

/**
 * Categorizes free-text ingredient lines into grocery categories.
 *
 * Normalization of the mapping list is done lazily on the first call to
 * {@link IngredientCategorizer.categorizeIngredient}, so creating an instance is cheap.
 *
 * Custom mappings are validated in the constructor. An unknown `category`
 * id (or a malformed mapping) throws a `RangeError` / `TypeError`
 * immediately instead of silently falling back to `OTHER`.
 *
 * Priority rule: matches are scored; the highest score wins. A keyword in
 * `extendMappings` overrides the same keyword (including its generated
 * singular/plural forms, case-insensitive) in the base list (the built-in data
 * or `mappings`): the base entry no longer matches through that keyword, so
 * the extension wins regardless of category. Base entries with a longer, more
 * specific keyword (e.g. `'cherry tomato'` vs an extension `'tomato'`) can
 * still win. On an exactly equal score the earlier entry wins, with
 * `extendMappings` entries placed before the base list.
 */
export class IngredientCategorizer {
  private baseMappings: IngredientMapping[]
  private extensionMappings: IngredientMapping[]
  private normalizedMappings: NormalizedMapping[] | null = null

  /**
   * @param options.mappings Replaces the built-in mapping list entirely.
   * @param options.extendMappings Added to the base list (the built-in data, or
   *   `mappings` when given). Their keywords override the same keywords in the base list.
   */
  constructor(options: IngredientCategorizerOptions = {}) {
    const { mappings, extendMappings } = options
    if (mappings !== undefined) validateMappings(mappings, 'mappings')
    if (extendMappings !== undefined) validateMappings(extendMappings, 'extendMappings')
    // Copy custom entries so later mutation by the caller cannot bypass validation
    // (normalization is lazy).
    this.baseMappings = mappings ? mappings.map(cloneMapping) : BUILT_IN_MAPPINGS
    this.extensionMappings = (extendMappings ?? []).map(cloneMapping)
  }

  // Basic term patterns for quick matching
  private basicPatterns: { keywords: string[], category: CategoryId, confidence: number }[] = [
    { keywords: ['can', 'canned', 'tinned','cans'], category: 'CANNED_JARRED', confidence: 0.8 },
    { keywords: ['frozen', 'freeze'], category: 'FROZEN', confidence: 0.9 },
    { keywords: ['ground', 'dried','powder'], category: 'PANTRY', confidence: 0.7 },
    { keywords: ['fresh'], category: 'PRODUCE', confidence: 0.6 },
    { keywords: ['jar', 'jarred'], category: 'CANNED_JARRED', confidence: 0.8 }
  ]

  /**
   * Categorize an ingredient line and provide a display name.
   *
   * Non-string input is treated as an empty string. Empty input yields the
   * `OTHER` category with confidence 0.1.
   *
   * @param ingredientText e.g. `'2 cups chopped tomato'`
   */
  categorizeIngredient(ingredientText: string): CategorizedIngredient {
    const originalText = (typeof ingredientText === 'string' ? ingredientText : '').trim()
    const lowerText = originalText.toLowerCase()

    const normalizedMappings = this.getNormalizedMappings()
    const words = lowerText.split(/\s+/).filter(Boolean)
    const patternMatches = this.getPatternMatches(lowerText, words)
    const patternBoosts = new Map<string, number>()
    for (const match of patternMatches) {
      const existing = patternBoosts.get(match.category) ?? 0
      if (match.boost > existing) {
        patternBoosts.set(match.category, match.boost)
      }
    }

    let bestMatch: {
      mapping: NormalizedMapping
      variant: VariantInfo
      matchType: MatchType
      score: number
    } | null = null

    let skippedFreshMatch: {
      mapping: NormalizedMapping
      variant: VariantInfo
      matchType: MatchType
      score: number
    } | null = null

    for (const mapping of normalizedMappings) {
      if (this.matchesExcludeKeyword(mapping, lowerText)) {
        continue
      }

      // Check if this fresh ingredient should be skipped due to preservation keywords
      const shouldSkip = this.shouldSkipFreshIngredient(mapping, patternMatches)

      for (const variant of mapping.variants) {
        const match = this.getVariantMatch(lowerText, variant)
        if (!match) {
          continue
        }

        let score = this.calculateScore({
          matchType: match.matchType,
          wordCount: variant.wordCount,
          charCount: variant.charCount,
          matchIndex: match.index,
          categorySortOrder: mapping.categorySortOrder
        })
        const boost = patternBoosts.get(mapping.category)
        if (boost) {
          score += boost
        }

        const currentMatch = { mapping, variant, matchType: match.matchType, score }

        // If this should be skipped, track it separately for potential use
        if (shouldSkip) {
          if (!skippedFreshMatch || score > skippedFreshMatch.score) {
            skippedFreshMatch = currentMatch
          }
        } else {
          // Normal matching - use for bestMatch
          if (!bestMatch || score > bestMatch.score) {
            bestMatch = currentMatch
          }
        }
      }
    }

    if (bestMatch) {
      const category = INGREDIENT_CATEGORIES[bestMatch.mapping.category]
      return {
        originalText,
        displayName: bestMatch.mapping.displayName,
        category,
        confidence: this.getConfidence(bestMatch.matchType)
      }
    }

    // If we skipped a fresh ingredient due to preservation keywords, use its display name
    // but categorize it according to the pattern (canned/frozen/dried)
    if (skippedFreshMatch && patternMatches.length > 0) {
      const strongestPattern = patternMatches.reduce((currentBest: PatternMatch, candidate: PatternMatch) =>
        candidate.boost > currentBest.boost ? candidate : currentBest
      )
      return {
        originalText,
        displayName: skippedFreshMatch.mapping.displayName,  // Use the fresh ingredient's name
        category: INGREDIENT_CATEGORIES[strongestPattern.category],  // But use pattern's category
        confidence: strongestPattern.confidence
      }
    }

    if (patternMatches.length > 0) {
      const strongestPattern = patternMatches.reduce((currentBest: PatternMatch, candidate: PatternMatch) =>
        candidate.boost > currentBest.boost ? candidate : currentBest
      )
      const displayName = this.buildPatternDisplayName(originalText, strongestPattern.keywords)
      return {
        originalText,
        displayName: this.capitalizeWords(displayName),
        category: INGREDIENT_CATEGORIES[strongestPattern.category],
        confidence: strongestPattern.confidence
      }
    }

    // Fallback to OTHER category
    return {
      originalText,
      displayName: this.capitalizeWords(originalText),
      category: INGREDIENT_CATEGORIES.OTHER,
      confidence: 0.1
    }
  }

  private getNormalizedMappings(): NormalizedMapping[] {
    if (this.normalizedMappings) {
      return this.normalizedMappings
    }
    const extensions = this.extensionMappings.map(mapping => this.normalizeMapping(mapping))
    const overridden = new Set<string>()
    for (const mapping of extensions) {
      for (const variant of mapping.variants) overridden.add(variant.value)
    }
    const base = this.baseMappings.map(mapping => this.normalizeMapping(mapping, overridden))
    // Extension entries come first: the match loop keeps the first of equal scores.
    this.normalizedMappings = [...extensions, ...base]
    return this.normalizedMappings
  }

  /**
   * @param overridden Variant values claimed by `extendMappings`; they are dropped from this mapping.
   */
  private normalizeMapping(mapping: IngredientMapping, overridden?: Set<string>): NormalizedMapping {
    const normalizedKeywords = this.normalizeKeywords(mapping.keywords)
    const variantSet = new Set<string>()
    const variants: VariantInfo[] = []

    const addVariant = (value: string) => {
      const trimmed = value.trim().toLowerCase()
      if (!trimmed || variantSet.has(trimmed) || overridden?.has(trimmed)) {
        return
      }

      const tokens = trimmed.split(/\s+/).filter(Boolean)
      const charCount = trimmed.replace(/\s+/g, '').length
      const useRegex = tokens.length === 1 && charCount <= 4
      const boundaryRegex = useRegex ? new RegExp(`\\b${this.escapeRegExp(trimmed)}\\b`) : undefined

      variantSet.add(trimmed)
      variants.push({
        value: trimmed,
        tokens,
        wordCount: tokens.length,
        charCount,
        useRegex,
        boundaryRegex
      })
    }

    normalizedKeywords.forEach(keyword => {
      const base = keyword.toLowerCase()
      addVariant(base)
      addVariant(pluralize.singular(base))
      addVariant(pluralize.plural(base))
    })

    const excludeRegexes = (mapping.excludeKeywords ?? [])
      .map(keyword => keyword.trim().toLowerCase())
      .filter(keyword => keyword.length > 0)
      .map(keyword => this.createWordBoundaryRegex(keyword))
    const categorySortOrder = INGREDIENT_CATEGORIES[mapping.category].sortOrder

    return {
      ...mapping,
      normalizedKeywords,
      variantSet,
      variants,
      excludeRegexes,
      categorySortOrder
    }
  }

  private getPatternMatches(lowerText: string, words: string[]): PatternMatch[] {
    const matches: PatternMatch[] = []

    for (const pattern of this.basicPatterns) {
      const matchedKeywords = pattern.keywords
        .map(keyword => keyword.trim().toLowerCase())
        .filter(keyword => keyword.length > 0 && this.containsPatternKeyword(lowerText, words, keyword))

      if (matchedKeywords.length > 0) {
        matches.push({
          category: pattern.category,
          confidence: pattern.confidence,
          keywords: matchedKeywords,
          boost: Math.round(pattern.confidence * 3000)
        })
      }
    }

    return matches
  }

  private containsPatternKeyword(lowerText: string, words: string[], keyword: string): boolean {
    if (!keyword.includes(' ')) {
      return words.includes(keyword)
    }

    return this.findWholeWordIndex(lowerText, keyword) !== -1
  }

  private getVariantMatch(lowerText: string, variant: VariantInfo): { matchType: MatchType, index: number } | null {
    if (variant.value === lowerText) {
      return { matchType: 'EXACT', index: 0 }
    }

    const wholeWordIndex = this.findWholeWordIndex(lowerText, variant.value, variant)
    if (wholeWordIndex !== -1) {
      return { matchType: 'WHOLE_WORD', index: wholeWordIndex }
    }

    const partialIndex = lowerText.indexOf(variant.value)
    if (partialIndex !== -1) {
      return { matchType: 'PARTIAL', index: partialIndex }
    }

    return null
  }

  private findWholeWordIndex(text: string, value: string, variant?: VariantInfo): number {
    const regex = variant?.boundaryRegex ?? new RegExp(`\\b${this.escapeRegExp(value)}\\b`)
    const match = regex.exec(text)
    return match ? match.index : -1
  }

  private calculateScore(params: { matchType: MatchType, wordCount: number, charCount: number, matchIndex: number, categorySortOrder: number }): number {
    const { matchType, wordCount, charCount, matchIndex, categorySortOrder } = params
    const matchTypeScore: Record<MatchType, number> = {
      EXACT: 10000,
      WHOLE_WORD: 1000,
      PARTIAL: 100
    }

    const baseScore = matchTypeScore[matchType]
    const wordScore = wordCount * 100
    const charScore = charCount
    const indexPenalty = matchIndex * 0.1
    const categoryScore = 10000 - categorySortOrder

    return baseScore + wordScore + charScore + categoryScore - indexPenalty
  }

  private getConfidence(matchType: MatchType): number {
    switch (matchType) {
      case 'EXACT':
        return 1.0
      case 'WHOLE_WORD':
        return 0.85
      default:
        return 0.6
    }
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  private buildPatternDisplayName(originalText: string, keywords: string[]): string {
    let result = originalText

    for (const keyword of keywords) {
      const escaped = this.escapeRegExp(keyword)
      const regex = new RegExp(`\\b${escaped}\\b`, 'ig')
      result = result.replace(regex, ' ')
    }

    result = result.replace(/\s+/g, ' ').trim()
    return result.length > 0 ? result : originalText
  }

  private capitalizeWords(text: string): string {
    return text.split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ')
  }

  private normalizeKeywords(keywords: string[] = []): string[] {
    const normalized: string[] = []
    keywords.forEach(keyword => {
      const trimmed = keyword.trim()
      if (!trimmed) return
      const exists = normalized.some(existing => existing.toLowerCase() === trimmed.toLowerCase())
      if (!exists) {
        normalized.push(trimmed)
      }
    })
    return normalized
  }

  private matchesExcludeKeyword(mapping: NormalizedMapping, lowerText: string): boolean {
    if (!mapping.excludeRegexes.length) return false
    return mapping.excludeRegexes.some(regex => regex.test(lowerText))
  }

  private shouldSkipFreshIngredient(mapping: NormalizedMapping, patternMatches: PatternMatch[]): boolean {
    // Only applies to fresh categories (PRODUCE and MEAT_SEAFOOD)
    if (mapping.category !== 'PRODUCE' && mapping.category !== 'MEAT_SEAFOOD') {
      return false
    }

    // Check if "fresh" pattern is present - if so, fresh takes precedence
    const hasFreshPattern = patternMatches.some(pm => pm.category === 'PRODUCE')
    if (hasFreshPattern) {
      return false  // Don't skip - "fresh" keyword takes precedence
    }

    // Check if any preservation patterns were detected (canned, frozen, dried)
    const preservationCategories = ['CANNED_JARRED', 'FROZEN', 'PANTRY']
    return patternMatches.some(pm => preservationCategories.includes(pm.category))
  }

  private createWordBoundaryRegex(term: string): RegExp {
    return new RegExp(`\\b${this.escapeRegExp(term)}\\b`, 'i')
  }

  /**
   * Get all categories sorted by sort order (a new array of frozen category objects).
   */
  getAllCategories(): IngredientCategory[] {
    return Object.values(INGREDIENT_CATEGORIES).sort((a, b) => a.sortOrder - b.sortOrder)
  }

  /**
   * Get a category by id, or `null` if the id is not a built-in category.
   * @param id e.g. `'PRODUCE'`
   */
  getCategoryById(id: string): IngredientCategory | null {
    return isCategoryId(id) ? INGREDIENT_CATEGORIES[id] : null
  }
}

/** Default instance using the built-in mappings. */
export const ingredientCategorizer = new IngredientCategorizer()

/**
 * Convenience wrapper around `ingredientCategorizer.categorizeIngredient`.
 * @param ingredientText e.g. `'2 cups chopped tomato'`
 */
export function categorizeIngredient(ingredientText: string): CategorizedIngredient {
  return ingredientCategorizer.categorizeIngredient(ingredientText)
}
