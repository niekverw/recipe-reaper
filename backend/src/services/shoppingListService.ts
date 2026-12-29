import { ingredientParser } from '../utils/ingredientParser'
import { getCategorizer, resolveLanguage, SUPPORTED_LANGUAGES } from 'ingredient-categorizer'
import type { CategorizedIngredient, IngredientLanguage } from 'ingredient-categorizer'

export interface ShoppingListItem {
  id: string
  userId: string
  householdId?: string
  ingredient: string
  description?: string
  quantity?: string
  unit?: string
  category?: string
  displayName?: string
  recipeId?: string
  recipeName?: string
  isCompleted: boolean
  createdAt: string
  updatedAt: string
}

export interface ParsedIngredient {
  quantity: number | null
  unitOfMeasure: string | null
  description: string | null
  originalText: string
}

export interface CategorizationLanguages {
  /** Language of the recipe the ingredient comes from (`recipes.language`), if any. */
  recipeLanguage?: string | null
  /** The user's preferred language, tried first when the language has to be guessed. */
  userLanguage?: string | null
}

/** Fallback matches in a guessed language must be whole-word/exact (confidence >= 0.85). */
const GUESSED_LANGUAGE_MIN_CONFIDENCE = 0.85

export class ShoppingListService {
  /**
   * Categorizes one ingredient line.
   *
   * - Recipe with a supported language: that language first; a non-OTHER result wins.
   *   Otherwise (mistagged recipe) English, the user's language and the other languages
   *   are tried; no match at all: the recipe-language result.
   * - No recipe, or an unsupported recipe language: an exact match in the user's language,
   *   then English at confidence >= 0.85, then the user's language and the other languages
   *   (>= 0.85 each), and finally the weaker English result.
   * Non-English guesses must be whole-word/exact matches (confidence >= 0.85).
   */
  static categorizeIngredient(text: string, languages: CategorizationLanguages = {}): CategorizedIngredient {
    const recipeLanguage = resolveLanguage(languages.recipeLanguage)
    const userLanguage = resolveLanguage(languages.userLanguage)
    const run = (language: IngredientLanguage) => getCategorizer(language).categorizeIngredient(text)
    const found = (result: CategorizedIngredient, minConfidence = 0) =>
      result.category.id !== 'OTHER' && result.confidence >= minConfidence

    const guess = (skip: Set<IngredientLanguage>): CategorizedIngredient | null => {
      const order = new Set<IngredientLanguage>(['en'])
      if (userLanguage) order.add(userLanguage)
      SUPPORTED_LANGUAGES.forEach(language => order.add(language))
      for (const language of order) {
        if (skip.has(language)) continue
        const result = run(language)
        if (found(result, language === 'en' ? 0 : GUESSED_LANGUAGE_MIN_CONFIDENCE)) return result
      }
      return null
    }

    if (recipeLanguage) {
      const own = run(recipeLanguage)
      if (found(own)) return own
      return guess(new Set([recipeLanguage])) ?? own
    }

    if (userLanguage && userLanguage !== 'en') {
      const own = run(userLanguage)
      if (found(own, 1)) return own
    }
    const english = run('en')
    if (found(english, GUESSED_LANGUAGE_MIN_CONFIDENCE)) return english
    const others = new Set<IngredientLanguage>(['en'])
    const guessed = guess(others)
    return guessed ?? english
  }

  /**
   * Determines if two shopping list items should be combined based on their similarity
   */
  static shouldCombineItems(item1: ShoppingListItem, item2: ShoppingListItem): boolean {
    // Must have same category
    if (item1.category !== item2.category) {
      return false
    }

    // Only combine items that have essentially the same ingredient text
    // (after normalizing quantities, units, etc.)
    const normalized1 = this.normalizeIngredientText(item1.ingredient)
    const normalized2 = this.normalizeIngredientText(item2.ingredient || '')

    return normalized1 === normalized2
  }

  /**
   * Normalizes ingredient text for comparison by removing quantities and units
   */
  private static normalizeIngredientText(ingredientText: string): string {
    return ingredientText
      .toLowerCase()
      .trim()
      // Remove leading quantities and units
      .replace(/^\d+(\.\d+)?\s*(cup|cups|tbsp|tsp|oz|lb|pound|gram|g|kg|ml|l|liter|clove|cloves|slice|slices|piece|pieces|can|cans|package|packages|bag|bags|bottle|bottles|jar|jars|teaspoon|teaspoons|tablespoon|tablespoons|ounce|ounces|pound|pounds|gram|grams|kilogram|kilograms|milliliter|milliliters|liter|liters)?\s*/i, '')
      // Remove extra whitespace
      .replace(/\s+/g, ' ')
      .trim()
  }

  /**
   * Lines with the same key may be combined: same normalised unit (none is its own) and same ingredient.
   * A range ("1-2 cups") has no single amount to add up: no key, always its own row.
   */
  private static combineKey(text: string): string | null {
    const parsed = ingredientParser.parseIngredient(text)[0]
    if (!parsed || parsed.quantity2) return null
    const name = parsed.description.toLowerCase().replace(/\s+/g, ' ').trim()
    return `${parsed.unitOfMeasureID ?? ''}|${name}`
  }

  /**
   * Attempts to combine quantities from two ingredients
   * Returns the combined ingredient text or null if combination fails
   */
  static combineQuantities(existingItem: ShoppingListItem, newIngredient: ParsedIngredient): string | null {
    try {
      // If existing item has no quantity, can't combine
      if (!existingItem.quantity) {
        return null
      }

      // If new ingredient has no quantity, can't combine
      if (!newIngredient.quantity) {
        return null
      }

      // Parse existing quantity
      const existingQuantity = parseFloat(existingItem.quantity)
      if (isNaN(existingQuantity)) {
        return null
      }

      // Combine quantities
      const combinedQuantity = existingQuantity + newIngredient.quantity

      // Reconstruct ingredient text
      const unit = newIngredient.unitOfMeasure || existingItem.unit || ''
      const description = newIngredient.description || existingItem.description || existingItem.displayName || ''

      return `${combinedQuantity} ${unit} ${description}`.trim()
    } catch (error) {
      console.warn('Failed to combine quantities:', error)
      return null
    }
  }

  /**
   * Processes ingredients for addition to shopping list, handling duplicates and combinations
   */
  static async processIngredientsForAddition(
    ingredients: string[],
    existingItems: ShoppingListItem[],
    scale: number = 1,
    languages: CategorizationLanguages = {}
  ): Promise<{
    itemsToAdd: Array<Omit<ShoppingListItem, 'id' | 'createdAt' | 'updatedAt'>>
    itemsToUpdate: Array<{ item: ShoppingListItem; newIngredient: string; newQuantity: string }>
    skippedCount: number
    /** The existing row behind each skipped duplicate */
    skippedItems: ShoppingListItem[]
  }> {
    const itemsToAdd: Array<Omit<ShoppingListItem, 'id' | 'createdAt' | 'updatedAt'>> = []
    const itemsToUpdate: Array<{ item: ShoppingListItem; newIngredient: string; newQuantity: string }> = []
    let skippedCount = 0
    const skippedItems: ShoppingListItem[] = []

    // Group existing items by unit + ingredient: quantities only add up in the same unit
    const existingByKey = new Map<string, ShoppingListItem>()
    for (const item of existingItems) {
      const key = this.combineKey(item.ingredient)
      if (key) existingByKey.set(key, item)
    }

    for (const ingredient of ingredients) {
      if (!ingredient || typeof ingredient !== 'string') continue

      // Scale the ingredient if needed
      const scaledIngredient = scale !== 1 ?
        ingredientParser.scaleIngredients([ingredient], scale)[0] :
        ingredient

      // Parse the ingredient
      const parsed = ingredientParser.parseIngredients([scaledIngredient])
      const parsedIngredient = parsed.length > 0 ? parsed[0] : null

      // Categorize the ingredient
      const categorized = this.categorizeIngredient(scaledIngredient, languages)

      // Check if we already have this exact ingredient
      const key = this.combineKey(scaledIngredient)
      const existingItem = key ? existingByKey.get(key) : undefined

      if (key && existingItem && parsedIngredient) {
        // Try to combine quantities
        const combinedIngredient = this.combineQuantities(existingItem, parsedIngredient)

        if (combinedIngredient && parsedIngredient.quantity) {
          // Update existing item
          const newQuantity = (parseFloat(existingItem.quantity || '0') + parsedIngredient.quantity).toString()
          itemsToUpdate.push({ item: existingItem, newIngredient: combinedIngredient, newQuantity })
          // A later line in this request adds to the new total
          existingByKey.set(key, { ...existingItem, ingredient: combinedIngredient, quantity: newQuantity })
          continue
        } else if (existingItem.quantity || !parsedIngredient.quantity) {
          // Can't combine quantities, but it's the same ingredient - skip
          skippedCount++
          skippedItems.push(existingItem)
          continue
        }
        // Only the new line has a quantity: keep it as its own row
      }

      // Add as new item
      const newItem: Omit<ShoppingListItem, 'id' | 'createdAt' | 'updatedAt'> = {
        userId: '', // Will be set by controller
        householdId: undefined, // Will be set by controller
        ingredient: scaledIngredient,
        description: parsedIngredient?.description || undefined,
        quantity: parsedIngredient?.quantity?.toString() || undefined,
        unit: parsedIngredient?.unitOfMeasure || undefined,
        category: categorized.category.id,
        displayName: categorized.displayName,
        recipeId: undefined, // Will be set by controller
        recipeName: undefined, // Will be set by controller
        isCompleted: false
      }

      itemsToAdd.push(newItem)
    }

    return { itemsToAdd, itemsToUpdate, skippedCount, skippedItems }
  }

  /**
   * Validates shopping list input data
   */
  static validateAddToShoppingListRequest(data: any): {
    isValid: boolean
    errors: string[]
  } {
    const errors: string[] = []

    if (!data || typeof data !== 'object') {
      errors.push('Request body must be an object')
      return { isValid: false, errors }
    }

    if (!Array.isArray(data.ingredients)) {
      errors.push('ingredients must be an array')
    } else if (data.ingredients.length === 0) {
      errors.push('ingredients array cannot be empty')
    } else if (data.ingredients.length > 100) {
      errors.push('ingredients array cannot contain more than 100 items')
    } else {
      for (let i = 0; i < data.ingredients.length; i++) {
        const ingredient = data.ingredients[i]
        if (typeof ingredient !== 'string') {
          errors.push(`ingredients[${i}] must be a string`)
        } else if (ingredient.trim().length === 0) {
          errors.push(`ingredients[${i}] cannot be empty`)
        } else if (ingredient.length > 500) {
          errors.push(`ingredients[${i}] cannot be longer than 500 characters`)
        }
      }
    }

    if (data.recipeId !== undefined && (typeof data.recipeId !== 'string' || data.recipeId.length > 100)) {
      errors.push('recipeId must be a string with maximum length 100')
    }

    if (data.recipeName !== undefined && (typeof data.recipeName !== 'string' || data.recipeName.length > 200)) {
      errors.push('recipeName must be a string with maximum length 200')
    }

    if (data.scale !== undefined && (typeof data.scale !== 'number' || data.scale < 0.1 || data.scale > 10)) {
      errors.push('scale must be a number between 0.1 and 10')
    }

    return { isValid: errors.length === 0, errors }
  }
}