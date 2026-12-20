import pluralize from 'pluralize'
import { DRY_GOODS_CATEGORIES, INGREDIENT_CATEGORIES, TIE_BREAK_RANK } from './categories'
import {
  PATTERN_CONFIDENCE,
  SUPPORTED_LANGUAGES,
  getLanguageData,
  isSupportedLanguage,
  resolveLanguage
} from './languages'
import type { IngredientLanguage, LanguageData } from './languages'
import { findCompoundRanges, findWholeWordIndex, isWordCharBefore, findWholeWordRanges, foldText, foldWithMap } from './text'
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

/** Compound matching only applies to pattern words of at least this length ("pot", "tk", "glas" stay whole-word only). */
const MIN_COMPOUND_PATTERN_LENGTH = 5

/** Shorter keywords may only match inside a longer word at its start (non-compound languages). */
const MIN_INNER_PARTIAL_LENGTH = 5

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
    if (mapping.weakKeywords !== undefined &&
        (!Array.isArray(mapping.weakKeywords) || mapping.weakKeywords.some((k: unknown) => typeof k !== 'string'))) {
      throw new TypeError(`IngredientCategorizer: ${where}.weakKeywords must be an array of strings`)
    }
    if (mapping.driedCategory !== undefined && !isCategoryId(mapping.driedCategory)) {
      throw new RangeError(
        `IngredientCategorizer: ${where} ("${mapping.displayName}") has unknown driedCategory ${JSON.stringify(mapping.driedCategory)}. ` +
        `Valid categories: ${Object.keys(INGREDIENT_CATEGORIES).join(', ')}`
      )
    }
  })
}

function cloneMapping(mapping: IngredientMapping): IngredientMapping {
  return {
    displayName: mapping.displayName,
    category: mapping.category,
    keywords: [...mapping.keywords],
    ...(mapping.excludeKeywords ? { excludeKeywords: [...mapping.excludeKeywords] } : {}),
    ...(mapping.weakKeywords ? { weakKeywords: [...mapping.weakKeywords] } : {}),
    ...(mapping.driedCategory ? { driedCategory: mapping.driedCategory } : {}),
    ...(mapping.legume ? { legume: true } : {})
  }
}

const ENGLISH = getLanguageData('en')

/**
 * The built-in English ingredient mappings (deeply frozen). Read-only; use
 * `extendMappings` or `mappings` to customize. For other languages see
 * {@link getBuiltInMappings}.
 */
export const DEFAULT_INGREDIENT_MAPPINGS: readonly IngredientMapping[] = ENGLISH.mappings

/**
 * The built-in mappings of a language (deeply frozen).
 * @throws RangeError for an unsupported language code
 */
export function getBuiltInMappings(language: IngredientLanguage = 'en'): readonly IngredientMapping[] {
  return getLanguageData(requireLanguage(language)).mappings
}

function requireLanguage(language: unknown): IngredientLanguage {
  const code = typeof language === 'string' ? language.trim().toLowerCase() : language
  if (!isSupportedLanguage(code)) {
    throw new RangeError(
      `IngredientCategorizer: unsupported language ${JSON.stringify(language)}. ` +
      `Supported languages: ${SUPPORTED_LANGUAGES.join(', ')}`
    )
  }
  return code
}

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
  /** The language whose built-in data, pattern words and matching rules are used. */
  readonly language: IngredientLanguage
  private languageData: LanguageData
  private baseMappings: readonly IngredientMapping[]
  private extensionMappings: IngredientMapping[]
  private normalizedMappings: NormalizedMapping[] | null = null
  private patterns: { category: CategoryId, confidence: number, keywords: string[] }[] | null = null

  /**
   * @param options.language Language of the built-in data: `'en'` (default), `'nl'`, `'de'`, `'fr'`, `'es'` or `'it'`.
   *   Throws a `RangeError` for any other value. Also selects the pattern words
   *   ("canned", "frozen", ...) used with `mappings` / `extendMappings`.
   * @param options.mappings Replaces the built-in mapping list entirely.
   * @param options.extendMappings Added to the base list (the built-in data, or
   *   `mappings` when given). Their keywords override the same keywords in the base list.
   */
  constructor(options: IngredientCategorizerOptions = {}) {
    const { mappings, extendMappings, language } = options
    this.language = language === undefined ? 'en' : requireLanguage(language)
    this.languageData = getLanguageData(this.language)
    if (mappings !== undefined) validateMappings(mappings, 'mappings')
    if (extendMappings !== undefined) validateMappings(extendMappings, 'extendMappings')
    // Copy custom entries so later mutation by the caller cannot bypass validation
    // (normalization is lazy).
    this.baseMappings = mappings ? mappings.map(cloneMapping) : this.languageData.mappings
    this.extensionMappings = (extendMappings ?? []).map(cloneMapping)
  }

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
    const lowerText = foldText(originalText)

    const normalizedMappings = this.getNormalizedMappings()
    const patternMatches = this.getPatternMatches(lowerText)
    const patternBoosts = new Map<string, number>()
    for (const match of patternMatches) {
      const existing = patternBoosts.get(match.category) ?? 0
      if (match.boost > existing) {
        patternBoosts.set(match.category, match.boost)
      }
    }

    type Candidate = {
      mapping: NormalizedMapping
      variant: VariantInfo
      matchType: MatchType
      score: number
      index: number
      skip: boolean
    }
    const candidates: Candidate[] = []

    for (const mapping of normalizedMappings) {
      if (this.matchesExcludeKeyword(mapping, lowerText)) {
        continue
      }

      // Check if this fresh ingredient should be skipped due to preservation keywords
      const skip = this.shouldSkipFreshIngredient(mapping, patternMatches)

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
        const boost = this.getPatternBoost(mapping.category, patternBoosts)
        if (boost) {
          score += boost
        }

        candidates.push({ mapping, variant, matchType: match.matchType, score, index: match.index, skip })
      }
    }

    let bestMatch: Candidate | null = null
    let skippedFreshMatch: Candidate | null = null

    for (const candidate of candidates) {
      if (candidate.variant.weak && this.isOutweighed(candidate, candidates, lowerText)) {
        continue
      }
      // Skipped entries are tracked separately for potential use
      if (candidate.skip) {
        if (!skippedFreshMatch || candidate.score > skippedFreshMatch.score) skippedFreshMatch = candidate
      } else if (!bestMatch || candidate.score > bestMatch.score) {
        bestMatch = candidate
      }
    }

    if (bestMatch) {
      const override = this.getPackagingOverride(bestMatch.mapping, patternMatches)
      return {
        originalText,
        displayName: bestMatch.mapping.displayName,
        category: INGREDIENT_CATEGORIES[override ? override.category : bestMatch.mapping.category],
        confidence: override ? override.confidence : this.getConfidence(bestMatch.matchType)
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
        // But use pattern's category ("dried basil" is a spice, "dried mushrooms" pantry)
        category: INGREDIENT_CATEGORIES[
          strongestPattern.category === 'PANTRY' && skippedFreshMatch.mapping.driedCategory
            ? skippedFreshMatch.mapping.driedCategory
            : strongestPattern.category
        ],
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

    const addVariant = (value: string, weak = false) => {
      const trimmed = foldText(value).trim()
      if (!trimmed || variantSet.has(trimmed) || overridden?.has(trimmed)) {
        return
      }

      const tokens = trimmed.split(/\s+/).filter(Boolean)
      const charCount = trimmed.replace(/\s+/g, '').length

      variantSet.add(trimmed)
      variants.push({
        value: trimmed,
        tokens,
        wordCount: tokens.length,
        charCount,
        ...(weak ? { weak: true } : {})
      })
    }

    normalizedKeywords.forEach(keyword => {
      const base = foldText(keyword)
      addVariant(base)
      if (this.languageData.pluralize) {
        addVariant(pluralize.singular(base))
        addVariant(pluralize.plural(base))
      }
    })

    // Weak keywords come last so a duplicate in `keywords` stays strong.
    ;(mapping.weakKeywords ?? []).forEach(keyword => addVariant(keyword, true))

    const excludeValues = (mapping.excludeKeywords ?? [])
      .map(keyword => foldText(keyword).trim())
      .filter(keyword => keyword.length > 0)
    const categorySortOrder = TIE_BREAK_RANK[mapping.category]

    return {
      ...mapping,
      normalizedKeywords,
      variantSet,
      variants,
      excludeValues,
      categorySortOrder
    }
  }

  /** Boost of the pattern words for an entry: "dried"/"ground"/"powder" favour all dry-goods sections. */
  private getPatternBoost(category: CategoryId, boosts: Map<string, number>): number {
    const own = boosts.get(category) ?? 0
    if (!DRY_GOODS_CATEGORIES.includes(category)) return own
    return Math.max(own, boosts.get('PANTRY') ?? 0, boosts.get('SPICES_HERBS') ?? 0)
  }

  private getPatterns(): { category: CategoryId, confidence: number, keywords: string[] }[] {
    if (!this.patterns) {
      this.patterns = (Object.keys(PATTERN_CONFIDENCE) as CategoryId[]).flatMap(category => {
        const words = this.languageData.patterns[category] ?? []
        const keywords = [...new Set(words.map(word => foldText(word).trim()).filter(word => word.length > 0))]
        return keywords.length > 0
          ? [{ category, confidence: PATTERN_CONFIDENCE[category] as number, keywords }]
          : []
      })
    }
    return this.patterns
  }

  private getPatternMatches(lowerText: string): PatternMatch[] {
    const matches: PatternMatch[] = []

    for (const pattern of this.getPatterns()) {
      // "fresh" words are too common as word parts (Frischkäse, vers-) for compound matching.
      const compound = pattern.category !== 'PRODUCE'
      const matchedKeywords = pattern.keywords.filter(keyword =>
        findWholeWordIndex(lowerText, keyword) !== -1 ||
        (compound && this.languageData.compounds && keyword.length >= MIN_COMPOUND_PATTERN_LENGTH &&
          !/[\s']/.test(keyword) && findCompoundRanges(lowerText, keyword).length > 0)
      )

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

  private getVariantMatch(lowerText: string, variant: VariantInfo): { matchType: MatchType, index: number } | null {
    if (variant.value === lowerText) {
      return { matchType: 'EXACT', index: 0 }
    }

    const wholeWordIndex = findWholeWordIndex(lowerText, variant.value)
    if (wholeWordIndex !== -1) {
      return { matchType: 'WHOLE_WORD', index: wholeWordIndex }
    }

    // Weak (ambiguous) keywords only count as whole words.
    if (variant.weak) {
      return null
    }

    // Short single-word keywords match inside unrelated words ("chia" in "cucchiaio"),
    // so outside English they only match as whole words. Dutch/German build compounds,
    // so their limit is lower.
    if (this.language !== 'en' && variant.wordCount === 1 && variant.charCount <= (this.languageData.compounds ? 3 : 4)) {
      return null
    }

    // Without compounds a partial match must start a word ("tomato" in "tomatoes"),
    // unless the keyword is long enough to be unlikely inside another word. This
    // keeps "egg" out of "reggiano", "ale" out of "gemalen" and "oj" out of "sojasaus".
    const requireWordStart = !this.languageData.compounds && variant.charCount < MIN_INNER_PARTIAL_LENGTH
    let from = 0
    for (;;) {
      const partialIndex = lowerText.indexOf(variant.value, from)
      if (partialIndex === -1) return null
      if (!requireWordStart || !isWordCharBefore(lowerText, partialIndex)) {
        return { matchType: 'PARTIAL', index: partialIndex }
      }
      from = partialIndex + 1
    }
  }

  /**
   * A weak keyword loses when another entry matches (whole word or better)
   * earlier in the line with no digit in between: in "chocolade, grof gehakt" the
   * chocolate is the ingredient and "gehakt" a preparation, while
   * "1 ui, 500 g gehakt" and "500 g gehakt met ui" keep the minced meat.
   */
  private isOutweighed(weak: { mapping: NormalizedMapping, index: number }, candidates: Array<{ mapping: NormalizedMapping, variant: VariantInfo, matchType: MatchType, index: number }>, lowerText: string): boolean {
    return candidates.some(other =>
      other.mapping !== weak.mapping &&
      !other.variant.weak &&
      other.matchType !== 'PARTIAL' &&
      other.index < weak.index &&
      !/\d/.test(lowerText.slice(other.index, weak.index))
    )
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

  private buildPatternDisplayName(originalText: string, keywords: string[]): string {
    const { folded, starts, ends } = foldWithMap(originalText)
    const removals: Array<[number, number]> = []
    const canCompound = this.languageData.compounds

    for (const keyword of keywords) {
      removals.push(...findWholeWordRanges(folded, keyword))
      if (canCompound && keyword.length >= MIN_COMPOUND_PATTERN_LENGTH && !/[\s']/.test(keyword)) {
        removals.push(...findCompoundRanges(folded, keyword))
      }
    }

    // Merge overlapping ranges so each piece is removed once.
    removals.sort((a, b) => a[0] - b[0])
    const merged: Array<[number, number]> = []
    for (const range of removals) {
      const last = merged[merged.length - 1]
      if (last && range[0] < last[1]) last[1] = Math.max(last[1], range[1])
      else merged.push([range[0], range[1]])
    }

    let result = originalText
    merged
      .reverse()
      .forEach(([start, end]) => {
        result = result.slice(0, starts[start]) + ' ' + result.slice(ends[end - 1])
      })

    result = result
      .replace(/\s+/g, ' ')
      .replace(/\s+([,;.)])/g, '$1')
      .replace(/\(\s*\)/g, '')
      .replace(/^[\s,;:.\-–()]+|[\s,;:\-–(]+$/g, '')
      .trim()
    return result.length > 0 ? result : originalText
  }

  private capitalizeWords(text: string): string {
    return text.split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ')
  }

  private normalizeKeywords(keywords: string[] = []): string[] {
    const normalized: string[] = []
    const seen = new Set<string>()
    keywords.forEach(keyword => {
      const trimmed = keyword.trim()
      if (!trimmed) return
      const folded = foldText(trimmed)
      if (!seen.has(folded)) {
        seen.add(folded)
        normalized.push(trimmed)
      }
    })
    return normalized
  }

  private matchesExcludeKeyword(mapping: NormalizedMapping, lowerText: string): boolean {
    return mapping.excludeValues.some(value => findWholeWordIndex(lowerText, value) !== -1)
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

    // Canned and frozen words re-categorize produce and meat. "Dried"/"ground"/"powder"
    // words only re-categorize produce: "ground beef", "carne molida" and
    // "carne macinata" are minced meat and stay in MEAT_SEAFOOD.
    const preservationCategories = mapping.category === 'PRODUCE'
      ? ['CANNED_JARRED', 'FROZEN', 'PANTRY', 'SPICES_HERBS']
      : ['CANNED_JARRED', 'FROZEN']
    return patternMatches.some(pm => preservationCategories.includes(pm.category))
  }

  /**
   * Packaging/preservation words that move the winning entry to another aisle
   * without changing its name: "1 jar salsa" and "1 Glas Sauerkraut" are
   * jarred goods, "frozen puff pastry" is a frozen product. Fresh produce and
   * meat are handled earlier (see shouldSkipFreshIngredient).
   */
  private getPackagingOverride(mapping: NormalizedMapping, patternMatches: PatternMatch[]): PatternMatch | null {
    // A jar of sambal or jam stays in its own section (spices, baking, spreads
    // and world foods are not touched); only the general pantry moves to the
    // jars. Pastry dough (baking) and bakery items follow the frozen word.
    const from = mapping.category === 'PANTRY' || (mapping.category === 'GRAINS_PASTA' && mapping.legume)
      ? 'CANNED_JARRED'
      : mapping.category === 'BAKERY' || mapping.category === 'BAKING' ? 'FROZEN' : null
    // An explicit "fresh" wins, as in shouldSkipFreshIngredient.
    if (!from || patternMatches.some(pm => pm.category === 'PRODUCE')) return null
    return patternMatches.find(pm => pm.category === from) ?? null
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

const categorizerCache = new Map<IngredientLanguage, IngredientCategorizer>()

/**
 * Shared, cached categorizer for a language with the built-in data.
 *
 * Accepts loose language tags (`'nl'`, `'NL'`, `'nl-BE'`). A missing or
 * unsupported language falls back to English instead of throwing, which
 * suits data like a recipe's optional `language` field.
 */
export function getCategorizer(language?: string | null): IngredientCategorizer {
  const code = resolveLanguage(language) ?? 'en'
  let instance = categorizerCache.get(code)
  if (!instance) {
    instance = code === 'en' ? ingredientCategorizer : new IngredientCategorizer({ language: code })
    categorizerCache.set(code, instance)
  }
  return instance
}
