import sharp from 'sharp'
import { generate } from './ai/llm'
import { parseJsonResponse } from './ai/json'
import { toServiceError } from './ai/errors'
import { RECIPE_PARSER_PROMPT, PAGE_TEXT_DESCRIPTION_PROMPT } from '../config/prompts'
import { logger } from '../utils/logger'
import { cleanImportedRecipe } from '../utils/recipeCleanup'

interface ParsedRecipeData {
  name: string
  description: string
  ingredients: string[]
  instructions: string[]
  prepTimeMinutes?: number
  cookTimeMinutes?: number
  totalTimeMinutes?: number
  servings?: number
  image?: string
  language?: string
}

/** Safety cap on page text sent to the model (the scraper already caps at ~20k). */
export const MAX_PAGE_TEXT_CHARS = 24000

const replaceAll = (s: string, token: string, value: string) => s.split(token).join(value)

/** Recipe parser prompt with the CRITICAL translate / don't-translate preamble at the top. */
export function buildParserPrompt(targetLanguage?: string): string {
  if (targetLanguage) {
    return `CRITICAL INSTRUCTION: You MUST translate the entire output to ${targetLanguage.toUpperCase()}. Every single text field (headers, name, description, all ingredients, all instructions) MUST be translated to ${targetLanguage}. Do NOT leave any text in the original language.\n\n${replaceAll(RECIPE_PARSER_PROMPT, '{translation_instruction}', `, translate to ${targetLanguage}`)}`
  }
  return `CRITICAL INSTRUCTION: DO NOT TRANSLATE ANYTHING. You must preserve the exact original language of the recipe. Keep all text fields (headers, name, description, ingredients, instructions) in their original language.\n\n${replaceAll(RECIPE_PARSER_PROMPT, '{translation_instruction}', '')}`
}

/** Shared validation of a parsed recipe response (text + image). */
export function parseRecipeResponse(content: string, defaultDescription: string): ParsedRecipeData {
  const parsed = parseJsonResponse<ParsedRecipeData>(content)
  if (!parsed.name || !parsed.ingredients || !parsed.instructions) {
    throw new Error('Missing required recipe fields in parsed data')
  }
  if (!Array.isArray(parsed.ingredients)) parsed.ingredients = []
  if (!Array.isArray(parsed.instructions)) parsed.instructions = []
  cleanImportedRecipe(parsed)
  if (!parsed.description) parsed.description = defaultDescription
  return parsed
}

class RecipeAiService {
  /** Format source-page text (article, tips, notes) for the description field, keeping the author's wording. */
  async formatPageText(text: string, recipeName: string, targetLanguage?: string): Promise<string> {
    if (!text?.trim()) {
      throw new Error('Page text is required')
    }

    const translationRule = targetLanguage
      ? `Translate everything to ${targetLanguage} (keep all content, just translate it).`
      : 'Keep the original language; do not translate.'
    const sourceHasHeaders = /^\*[^*\n]+\*[ \t]*$/m.test(text)
    const structureRule = sourceHasHeaders
      ? 'Keep the section headers exactly as written ("*Header*" lines); do not add, rename or remove headers.'
      : 'The text has no section headers: group it into logical sections and add a short "*Header*" above each (e.g. "*Overview*", "*Serving Suggestions*", "*Ingredient Notes*", "*Tips*", "*Storage*"). Headers are the only words you may add.'
    const prompt = PAGE_TEXT_DESCRIPTION_PROMPT
      .replace('{recipe_name}', () => recipeName || 'unknown')
      .replace('{translation_rule}', () => translationRule)
      .replace('{structure_rule}', () => structureRule)

    try {
      return await generate({ prompt: prompt + text.trim().slice(0, MAX_PAGE_TEXT_CHARS), label: 'page text formatting' })
    } catch (error) {
      logger.error('AI page text formatting error:', error)
      throw toServiceError('format page text', error)
    }
  }

  async parseRecipeText(text: string, targetLanguage?: string, additionalContext?: string): Promise<ParsedRecipeData> {
    if (!text?.trim()) {
      throw new Error('Recipe text is required')
    }

    const sections = [buildParserPrompt(targetLanguage)]
    if (additionalContext?.trim()) {
      sections.push('ADDITIONAL USER NOTES TO INFORM THE RECIPE (FOLLOW THESE IF POSSIBLE):\n' + additionalContext.trim())
    }
    sections.push(text)

    try {
      const content = await generate({ prompt: sections.join('\n\n'), json: true, label: 'recipe parsing' })
      return parseRecipeResponse(content, 'Recipe imported from text')
    } catch (error) {
      logger.error('AI recipe parsing error:', error)
      throw toServiceError('parse recipe text', error)
    }
  }

  async parseRecipeFromImage(imageBuffer: Buffer, targetLanguage?: string): Promise<ParsedRecipeData> {
    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error('Image buffer is required')
    }

    const prompt = buildParserPrompt(targetLanguage) +
      '\n\nExtract the recipe information from this image and return it in the specified JSON format.'

    try {
      logger.debug(`Original image size: ${(imageBuffer.length / 1024 / 1024).toFixed(2)} MB`)
      // Downsample to cut cost/latency; recipe text stays readable at lower resolutions
      const processed = await sharp(imageBuffer)
        .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 85, progressive: true })
        .toBuffer()
      logger.debug(`Processed image size: ${(processed.length / 1024 / 1024).toFixed(2)} MB`)

      const content = await generate({
        prompt,
        image: { data: processed.toString('base64'), mimeType: 'image/jpeg' },
        json: true,
        label: 'image recipe parsing'
      })
      return parseRecipeResponse(content, 'Recipe imported from image')
    } catch (error) {
      logger.error('AI image recipe parsing error:', error)
      throw toServiceError('parse recipe from image', error)
    }
  }
}

export const recipeAiService = new RecipeAiService()
