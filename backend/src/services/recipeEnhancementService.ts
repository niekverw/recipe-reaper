import { generate } from './ai/llm'
import { parseJsonResponse } from './ai/json'
import { toServiceError } from './ai/errors'
import { getRecipeEnhancementPrompt } from '../config/prompts'
import { logger } from '../utils/logger'

interface RecipeEnhancementData {
  cookingTips: string[]
  traditionalNotes: string
  modernVariations: string[]
  troubleshooting: string[]
  servingSuggestions: string[]
  storageNotes: string
}

interface RecipeData {
  name: string
  description: string
  ingredients: string[]
  instructions: string[]
  prepTimeMinutes?: number
  cookTimeMinutes?: number
  servings?: number
  language?: string
}

class RecipeEnhancementService {
  async enhanceRecipe(recipeData: RecipeData): Promise<RecipeEnhancementData> {
    if (!recipeData.name?.trim() || !recipeData.ingredients?.length || !recipeData.instructions?.length) {
      throw new Error('Recipe must have name, ingredients, and instructions to enhance')
    }

    logger.debug(`Enhancement service called for recipe: ${recipeData.name}`)
    logger.debug(`Recipe data language: ${recipeData.language}`)

    // Format recipe data for the AI prompt
    const recipeText = this.formatRecipeForPrompt(recipeData)

    try {
      const prompt = getRecipeEnhancementPrompt(recipeData.language)
      logger.debug('Generated enhancement prompt:', prompt)

      const content = await generate({
        prompt: `${prompt}\n\nRecipe to enhance:\n${recipeText}`,
        json: true,
        label: 'chef notes'
      })
      const enhancementData = parseJsonResponse<RecipeEnhancementData>(content)

      // Validate and sanitize the response
      const sanitizedData: RecipeEnhancementData = {
        cookingTips: Array.isArray(enhancementData.cookingTips) ? enhancementData.cookingTips : [],
        traditionalNotes: typeof enhancementData.traditionalNotes === 'string' ? enhancementData.traditionalNotes : '',
        modernVariations: Array.isArray(enhancementData.modernVariations) ? enhancementData.modernVariations : [],
        troubleshooting: Array.isArray(enhancementData.troubleshooting) ? enhancementData.troubleshooting : [],
        servingSuggestions: Array.isArray(enhancementData.servingSuggestions) ? enhancementData.servingSuggestions : [],
        storageNotes: typeof enhancementData.storageNotes === 'string' ? enhancementData.storageNotes : ''
      }

      return sanitizedData
    } catch (error) {
      logger.error('Recipe Enhancement Error:', error)
      throw toServiceError('enhance recipe', error)
    }
  }

  private formatRecipeForPrompt(recipeData: RecipeData): string {
    let formatted = `Recipe Name: ${recipeData.name}\n\n`

    if (recipeData.description) {
      formatted += `Description: ${recipeData.description}\n\n`
    }

    formatted += `Ingredients:\n${recipeData.ingredients.map(ing => `- ${ing}`).join('\n')}\n\n`

    formatted += `Instructions:\n${recipeData.instructions.map((inst, i) => `${i + 1}. ${inst}`).join('\n')}\n\n`

    if (recipeData.prepTimeMinutes) {
      formatted += `Prep Time: ${recipeData.prepTimeMinutes} minutes\n`
    }
    if (recipeData.cookTimeMinutes) {
      formatted += `Cook Time: ${recipeData.cookTimeMinutes} minutes\n`
    }
    if (recipeData.servings) {
      formatted += `Servings: ${recipeData.servings}\n`
    }

    return formatted
  }
}

export const recipeEnhancementService = new RecipeEnhancementService()
export type { RecipeEnhancementData }