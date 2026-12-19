import { getGeminiClient, GEMINI_MODEL, isRateLimitError, AiRateLimitError } from './geminiClient'
import { RECIPE_PARSER_PROMPT, PAGE_TEXT_DESCRIPTION_PROMPT } from '../config/prompts'
import sharp from 'sharp'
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

export const PAGE_TEXT_CHUNK_SIZE = 6000

/**
 * Split page text into chunks of at most maxLen chars, preferring "*Header*" line
 * boundaries, then blank lines, then single newlines/hard cuts.
 */
export function splitPageTextIntoChunks(text: string, maxLen: number = PAGE_TEXT_CHUNK_SIZE): string[] {
  const trimmed = text.trim()
  if (trimmed.length <= maxLen) return trimmed ? [trimmed] : []

  const isHeader = (line: string) => /^\*[^*\n]+\*$/.test(line.trim())

  // Break into sections starting at header lines
  const sections: string[] = []
  let current: string[] = []
  for (const line of trimmed.split('\n')) {
    if (isHeader(line) && current.some(l => l.trim())) {
      sections.push(current.join('\n'))
      current = []
    }
    current.push(line)
  }
  if (current.length) sections.push(current.join('\n'))

  // Break oversized sections at blank lines, then lines, then hard cuts
  const pieces: string[] = []
  const splitBy = (part: string, seps: string[]): string[] => {
    if (part.length <= maxLen) return [part]
    if (!seps.length) {
      const out: string[] = []
      for (let i = 0; i < part.length; i += maxLen) out.push(part.slice(i, i + maxLen))
      return out
    }
    const [sep, ...rest] = seps
    const out: string[] = []
    let buf = ''
    for (const unit of part.split(sep)) {
      for (const u of splitBy(unit, rest)) {
        if (buf && buf.length + sep.length + u.length > maxLen) {
          out.push(buf)
          buf = u
        } else {
          buf = buf ? buf + sep + u : u
        }
      }
    }
    if (buf) out.push(buf)
    return out
  }
  for (const section of sections) pieces.push(...splitBy(section, ['\n\n', '\n']))

  // Greedily merge pieces up to maxLen
  const chunks: string[] = []
  let buf = ''
  for (const piece of pieces) {
    if (buf && buf.length + 2 + piece.length > maxLen) {
      chunks.push(buf)
      buf = piece
    } else {
      buf = buf ? `${buf}\n\n${piece}` : piece
    }
  }
  if (buf) chunks.push(buf)
  return chunks.map(c => c.trim()).filter(Boolean)
}

class GeminiService {
  /**
   * Format source-page text (article, tips, notes) for the description field, keeping the
   * author's wording. Long text is chunked and the chunks are formatted in parallel.
   */
  async formatPageText(text: string, recipeName: string, targetLanguage?: string): Promise<string> {
    if (!text?.trim()) {
      throw new Error('Page text is required')
    }

    const translationRule = targetLanguage
      ? `Translate everything to ${targetLanguage} (keep all content, just translate it).`
      : 'Keep the original language; do not translate.'
    const prompt = PAGE_TEXT_DESCRIPTION_PROMPT
      .replace('{recipe_name}', () => recipeName || 'unknown')
      .replace('{translation_rule}', () => translationRule)

    const formatChunk = async (chunk: string): Promise<string> => {
      const response = await getGeminiClient().models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt + chunk
      })
      let out = (response.text || '').trim()
      out = out.replace(/^```[a-z]*\s*\n?/i, '').replace(/\n?```\s*$/, '').trim()
      if (!out) {
        throw new Error('No response from Gemini')
      }
      return out
    }

    try {
      const chunks = splitPageTextIntoChunks(text)
      logger.debug(`Formatting page text in ${chunks.length} chunk(s) with model: ${GEMINI_MODEL}`)
      const results = await Promise.all(chunks.map(formatChunk))
      return results.join('\n\n')
    } catch (error) {
      logger.error('Gemini page text formatting error:', error)
      if (error instanceof Error) {
        if (isRateLimitError(error)) {
          throw new AiRateLimitError()
        }
        if (error.message.includes('API key') || error.message.includes('invalid_api_key')) {
          throw new Error('AI service configuration error. Please contact support.')
        }
        throw new Error(`Failed to format page text: ${error.message}`)
      }
      throw new Error('Failed to format page text: Unknown error')
    }
  }

  async parseRecipeText(text: string, targetLanguage?: string, additionalContext?: string): Promise<ParsedRecipeData> {
    if (!text?.trim()) {
      throw new Error('Recipe text is required')
    }

    // Build prompt with language instruction at the TOP for maximum attention
    let systemPrompt: string
    if (targetLanguage) {
      systemPrompt = `CRITICAL INSTRUCTION: You MUST translate the entire output to ${targetLanguage.toUpperCase()}. Every single text field (headers, name, description, all ingredients, all instructions) MUST be translated to ${targetLanguage}. Do NOT leave any text in the original language.\n\n${RECIPE_PARSER_PROMPT.replace('{translation_instruction}', `, translate to ${targetLanguage}`)}`
    } else {
      systemPrompt = `CRITICAL INSTRUCTION: DO NOT TRANSLATE ANYTHING. You must preserve the exact original language of the recipe. Keep all text fields (headers, name, description, ingredients, instructions) in their original language.\n\n${RECIPE_PARSER_PROMPT.replace('{translation_instruction}', '')}`
    }

    try {
      logger.debug(`Making Gemini API call with model: ${GEMINI_MODEL}`)
      const promptSections = [systemPrompt]

      if (additionalContext?.trim()) {
        promptSections.push(
          'ADDITIONAL USER NOTES TO INFORM THE RECIPE (FOLLOW THESE IF POSSIBLE):\n' +
          additionalContext.trim()
        )
      }

      promptSections.push(text)

      const composedPrompt = promptSections.join('\n\n')

      const response = await getGeminiClient().models.generateContent({
        model: GEMINI_MODEL,
        contents: composedPrompt
      })
      const content = response.text

      logger.debug('Gemini API call successful')

      if (!content) {
        throw new Error('No response from Gemini')
      }

      // Parse the JSON response
      let parsedData: ParsedRecipeData
      try {
        parsedData = JSON.parse(content)
      } catch (error) {
        // If JSON parsing fails, try to extract JSON from the response
        const jsonMatch = content.match(/\{[\s\S]*\}/)
        if (jsonMatch) {
          parsedData = JSON.parse(jsonMatch[0])
        } else {
          throw new Error('Invalid JSON response from Gemini')
        }
      }

      // Validate required fields
      if (!parsedData.name || !parsedData.ingredients || !parsedData.instructions) {
        throw new Error('Missing required recipe fields in parsed data')
      }

      // Ensure arrays are arrays
      if (!Array.isArray(parsedData.ingredients)) {
        parsedData.ingredients = []
      }
      if (!Array.isArray(parsedData.instructions)) {
        parsedData.instructions = []
      }
      cleanImportedRecipe(parsedData)

      // Set default description if missing
      if (!parsedData.description) {
        parsedData.description = 'Recipe imported from text'
      }

      return parsedData
    } catch (error) {
      logger.error('Gemini API Error:', error)
      if (error instanceof Error) {
        // Check for rate limit errors
        if (isRateLimitError(error)) {
          throw new AiRateLimitError()
        }
        // Check for API key errors
        if (error.message.includes('API key') || error.message.includes('invalid_api_key')) {
          throw new Error('AI service configuration error. Please contact support.')
        }
        throw new Error(`Failed to parse recipe text: ${error.message}`)
      }
      throw new Error('Failed to parse recipe text: Unknown error')
    }
  }

  async parseRecipeFromImage(imageBuffer: Buffer, targetLanguage?: string): Promise<ParsedRecipeData> {
    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error('Image buffer is required')
    }

    // Build prompt with language instruction at the TOP for maximum attention
    let systemPrompt: string
    if (targetLanguage) {
      systemPrompt = `CRITICAL INSTRUCTION: You MUST translate the entire output to ${targetLanguage.toUpperCase()}. Every single text field (name, description, all ingredients, all instructions) MUST be translated to ${targetLanguage}. Do NOT leave any text in the original language.\n\n${RECIPE_PARSER_PROMPT.replace('{name_translation_instruction}', `, translate to ${targetLanguage}`)}`
    } else {
      systemPrompt = `CRITICAL INSTRUCTION: DO NOT TRANSLATE ANYTHING. You must preserve the exact original language of the recipe. Keep all text fields (name, description, ingredients, instructions) in their original language.\n\n${RECIPE_PARSER_PROMPT.replace('{name_translation_instruction}', '')}`
    }

    try {
      logger.debug(`Making Gemini vision API call with model: ${GEMINI_MODEL}`)
      // Downsample the image to reduce API costs and improve processing speed
      // Recipe text is usually readable even at lower resolutions
      logger.debug(`Original image size: ${(imageBuffer.length / 1024 / 1024).toFixed(2)} MB`)

      const processedImageBuffer = await sharp(imageBuffer)
        .resize(1200, 1200, {
          fit: 'inside',
          withoutEnlargement: true
        })
        .jpeg({
          quality: 85,
          progressive: true
        })
        .toBuffer()

      logger.debug(`Processed image size: ${(processedImageBuffer.length / 1024 / 1024).toFixed(2)} MB`)

      // Convert buffer to base64
      const base64Image = processedImageBuffer.toString('base64')

      const response = await getGeminiClient().models.generateContent({
        model: GEMINI_MODEL,
        contents: [
          systemPrompt + '\n\nExtract the recipe information from this image and return it in the specified JSON format.',
          {
            inlineData: {
              data: base64Image,
              mimeType: 'image/jpeg'
            }
          }
        ]
      })
      const content = response.text

      logger.debug('Gemini vision API call successful')

      if (!content) {
        throw new Error('No response from Gemini')
      }

      // Parse the JSON response
      let parsedData: ParsedRecipeData
      try {
        parsedData = JSON.parse(content)
      } catch (error) {
        // If JSON parsing fails, try to extract JSON from the response
        const jsonMatch = content.match(/\{[\s\S]*\}/)
        if (jsonMatch) {
          parsedData = JSON.parse(jsonMatch[0])
        } else {
          throw new Error('Invalid JSON response from Gemini vision')
        }
      }

      // Validate required fields
      if (!parsedData.name || !parsedData.ingredients || !parsedData.instructions) {
        throw new Error('Missing required recipe fields in parsed data')
      }

      // Ensure arrays are arrays
      if (!Array.isArray(parsedData.ingredients)) {
        parsedData.ingredients = []
      }
      if (!Array.isArray(parsedData.instructions)) {
        parsedData.instructions = []
      }
      cleanImportedRecipe(parsedData)

      // Set default description if missing
      if (!parsedData.description) {
        parsedData.description = 'Recipe imported from image'
      }

      return parsedData
    } catch (error) {
      logger.error('Gemini Vision API Error:', error)
      if (error instanceof Error) {
        // Check for rate limit errors
        if (isRateLimitError(error)) {
          throw new AiRateLimitError()
        }
        // Check for API key errors
        if (error.message.includes('API key') || error.message.includes('invalid_api_key')) {
          throw new Error('AI service configuration error. Please contact support.')
        }
        throw new Error(`Failed to parse recipe from image: ${error.message}`)
      }
      throw new Error('Failed to parse recipe from image: Unknown error')
    }
  }
}

export const geminiService = new GeminiService()
