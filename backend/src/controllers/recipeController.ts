import { Request, Response, NextFunction } from 'express'
import { recipeModel } from '../models/recipeModel'
import { CreateRecipeRequest, UpdateRecipeRequest, RecipeFilters, IngredientCategory, isVisibility, Recipe } from '../types/recipe'
import { createError } from '../middleware/errorHandler'
import { AiRateLimitError, AiUnavailableError } from '../services/ai/errors'
import { recipeAiService } from '../services/recipeAiService'
import { recipeEnhancementService } from '../services/recipeEnhancementService'
import { imageService, isValidImageFilename } from '../services/imageService'
import { scraperService } from '../services/scraperService'
import { authorizationService } from '../services/authorizationService'
import { commentModel } from '../models/commentModel'
import { friendshipModel } from '../models/friendshipModel'
import { User } from '../types/user'
import { isSupportedLanguage, SUPPORTED_LANGUAGE_CODES } from '../utils/languageHelper'
import { logger } from '../utils/logger'
import { normalizeChefNotes } from '../utils/chefNotes'
import {
  parseServings,
  normalizeArray,
  buildRecipeTextFromScrape,
  parseImageUrl,
  withSiteSummary
} from '../utils/recipeHelpers'
import { normalizeInstructions } from '../utils/instructionNormalizer'
import { cleanTitle, cleanDescription, cleanSourceUrl } from '../utils/recipeCleanup'

const isAiRateLimit = (error: Error): boolean =>
  error instanceof AiRateLimitError || /rate limit|quota/i.test(error.message)

/** Error code of the 404 that tells the page to show the friend teaser (see getRecipeById) */
const FRIEND_SHARED_CODE = 'FRIEND_SHARED'

const MIN_FORMATTED_PAGE_TEXT = 100

interface ScrapeRecipeRequest {
  url: string
  targetLanguage?: string
  additionalContext?: string
  includePageText?: boolean
}

interface ParseTextRecipeRequest {
  text: string
  additionalContext?: string
}

// Accepts ?tags=a,b (legacy comma form) and/or repeated ?tags=a&tags=b (arrives as array)
const parseTagsParam = (raw: unknown): string[] | undefined => {
  const values = Array.isArray(raw) ? raw : [raw]
  const tags = values
    .filter((v): v is string => typeof v === 'string')
    .flatMap(v => (Array.isArray(raw) ? [v] : v.split(',')))
    .map(t => t.trim())
    .filter(Boolean)
  return tags.length > 0 ? tags : undefined
}

export type ScrapeFailureCode =
  | 'SOURCE_UNSUPPORTED'
  | 'SOURCE_NO_RECIPE'
  | 'SOURCE_BLOCKED'
  | 'SOURCE_NOT_FOUND'
  | 'SOURCE_UNREACHABLE'

/** Map scraper error text (Python/requests/recipe-scrapers) to a stable failure code. */
export function classifyScrapeFailure(message: string): ScrapeFailureCode | undefined {
  const m = message.toLowerCase()
  const httpStatus = message.match(/\b([45]\d{2}) (?:client|server) error/i)?.[1]

  if (m.includes('not supported') || m.includes('not currently supported')) return 'SOURCE_UNSUPPORTED'
  if (/no recipe schema|schema ?org.*not found|no ingredients|no instructions|could not extract/.test(m)) return 'SOURCE_NO_RECIPE'
  if (httpStatus === '403' || httpStatus === '429' || /cloudflare|forbidden|too many requests|captcha|access denied/.test(m)) return 'SOURCE_BLOCKED'
  if (httpStatus === '404' || httpStatus === '410') return 'SOURCE_NOT_FOUND'
  if (!httpStatus && (/\b(404|410)\b/.test(m) || m.includes('not found'))) return 'SOURCE_NOT_FOUND'
  if (/timeout|timed out|network|connectionerror|connection (?:error|refused|reset|aborted)|name resolution|econn|enotfound/.test(m)) return 'SOURCE_UNREACHABLE'
  return undefined
}

const SCOPES = ['my', 'friends', 'public', 'feed', 'all'] as const
const parseScope = (raw: unknown, fallback: (typeof SCOPES)[number]) =>
  SCOPES.find(s => s === raw) ?? fallback

/**
 * Don't reveal the id, name or owner of an original the viewer can't see (it may have become Private after the copy).
 * Every response that carries a recipe built for the viewer goes through this.
 */
async function hideUnviewableSource(recipe: Recipe, user: User | undefined): Promise<void> {
  if (!recipe.copiedFrom) return
  const source = await recipeModel.getAccessInfo(recipe.copiedFrom)
  if (!source || !(await authorizationService.canViewRecipe(user, source))) {
    delete recipe.copiedFrom
    delete recipe.copiedFromName
    delete recipe.copiedFromUsername
  } else if (!user || await authorizationService.userHasHouseholdAccess(user, source.userId, source.householdId)) {
    // "Saved from @username" is for someone else's recipe, shown to signed-in viewers only
    delete recipe.copiedFromUsername
  }
}

export const recipeController = {
  async getRecipes(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined

      const rawScope = req.query.scope
      const scope = parseScope(rawScope, 'all')

      const parsedLimit = parseInt(req.query.limit as string, 10)
      const parsedOffset = parseInt(req.query.offset as string, 10)
      const limit = Number.isNaN(parsedLimit) ? undefined : parsedLimit
      const offset = Number.isNaN(parsedOffset) ? undefined : parsedOffset

      const filters: RecipeFilters = {
        search: req.query.search as string,
        sortBy: req.query.sortBy as 'name' | 'time' | 'servings' | 'recent',
        visibility: isVisibility(req.query.visibility) ? req.query.visibility : undefined,
        tags: parseTagsParam(req.query.tags),
        limit: limit !== undefined ? Math.min(Math.max(limit, 1), 100) : undefined,
        offset: offset !== undefined ? Math.max(offset, 0) : undefined,
        mine: req.query.mine === 'true',
        // Add user context for access control
        userId: user?.id,
        householdId: user?.householdId,
        scope: scope
      }

      if (scope === 'feed') {
        if (!user) throw createError('Authentication required', 401)
        res.json(await recipeModel.findFeedPage(filters))
        return
      }

      const summary = req.query.fields === 'summary'
      const { recipes, total } = await recipeModel.findPage(filters, summary)
      res.json({ recipes, total })
    } catch (error) {
      next(error)
    }
  },

  async getRecipeById(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      const { id } = req.params
      // ?s= is the share token from an "anyone with the link" share URL.
      // Respond 404 (not 403) when not allowed, so private recipe ids aren't confirmed.
      const access = await recipeModel.getAccessInfo(id)
      if (!access || !(await authorizationService.canViewRecipe(user, access, req.query.s))) {
        // Teaser signal: only a Friends recipe opened with its owner's CURRENT household friend code (?f=).
        // It carries no recipe content and never grants access; everything else is the plain 404.
        const code = typeof req.query.f === 'string' ? req.query.f : ''
        if (access?.visibility === 'friends' && code) {
          const shared = await friendshipModel.previewByCode(code)
          if (shared && shared.householdId === (await authorizationService.recipeHouseholdId(access))) {
            throw createError('Recipe not found', 404, FRIEND_SHARED_CODE)
          }
        }
        throw createError('Recipe not found', 404)
      }

      const recipe = await recipeModel.findById(id, user?.id, user?.householdId)
      if (!recipe) {
        throw createError('Recipe not found', 404)
      }

      await hideUnviewableSource(recipe, user)

      // Someone else's recipe: point at this household's saved copy, if there is one
      if (user && !recipe.canEdit) {
        recipe.savedRecipeId = await recipeModel.findSavedCopyId(id, user)
      }

      // Comments: only people who may comment learn anything about them (count, author)
      if (user && await authorizationService.canCommentOnRecipe(user, access)) {
        recipe.canComment = true
        recipe.commentCount = await commentModel.count(id)
      }

      // Author @username goes to everyone who can open the recipe (the owner knows, so nothing is sent);
      // the display name only to the author's own household and its friends.
      if (!user || access.userId !== user.id) {
        const author = await recipeModel.findAuthor(id)
        if (author) {
          recipe.authorUsername = author.username
          const visible = await friendshipModel.nameVisibleHouseholds(user?.householdId, [author.householdId])
          if (author.householdId && visible.has(author.householdId)) recipe.authorDisplayName = author.displayName
        }
      }

      res.json({ recipe })
    } catch (error) {
      next(error)
    }
  },

  async createRecipe(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined

      const recipeData: CreateRecipeRequest = req.body

      const normalizedLanguage = recipeData.language?.trim().toLowerCase()

      if (!normalizedLanguage || !isSupportedLanguage(normalizedLanguage)) {
        throw createError(
          `A valid recipe language is required. Supported codes: ${SUPPORTED_LANGUAGE_CODES.join(', ')}`,
          400
        )
      }

      recipeData.language = normalizedLanguage
      // Only "copy" and "save" set copiedFrom; a client-supplied one could point at a recipe it may not see
      delete recipeData.copiedFrom

      if (recipeData.visibility !== undefined && !isVisibility(recipeData.visibility)) {
        throw createError("visibility must be 'household', 'friends' or 'public'", 400)
      }

      // Validation
      if (!recipeData.name?.trim()) {
        throw createError('Recipe name is required', 400)
      }
      if (!recipeData.description?.trim()) {
        throw createError('Recipe description is required', 400)
      }
      if (!recipeData.ingredients?.length) {
        throw createError('At least one ingredient is required', 400)
      }
      if (!recipeData.instructions?.length) {
        throw createError('At least one instruction is required', 400)
      }

      // Add user context
      if (user) {
        const typedUser = user as User
        recipeData.userId = typedUser.id
        if (recipeData.householdId && typedUser.householdId) {
          // If sharing to household, verify user is in that household
          if (typedUser.householdId !== recipeData.householdId) {
            throw createError('You can only share recipes to your own household', 403)
          }
        }
      } else {
        // In test mode, use an existing user ID from previous test recipes
        recipeData.userId = 'cc54f8f1-0c65-4789-9787-463e5e1223df'
      }

      const recipe = await recipeModel.create(recipeData)
      res.status(201).json({ recipe })
    } catch (error) {
      next(error)
    }
  },

  async updateRecipe(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined

      const { id } = req.params
      const updates: UpdateRecipeRequest = req.body

      if (updates.visibility !== undefined && !isVisibility(updates.visibility)) {
        throw createError("visibility must be 'household', 'friends' or 'public'", 400)
      }

      const existingRecipe = await recipeModel.findById(id)
      if (!existingRecipe) {
        throw createError('Recipe not found', 404)
      }

      // Check authorization: user must own the recipe or it must be in their household
      if (user) {
        const canEdit = await authorizationService.canEditRecipe(
          user,
          existingRecipe.userId,
          existingRecipe.householdId
        )

        if (!canEdit) {
          throw createError('You do not have permission to update this recipe', 403)
        }
      }
      // In test mode, skip authorization checks

      // Process external image if provided
      if (updates.image && await imageService.isExternalUrl(updates.image)) {
        try {
          logger.debug(`Processing external image for recipe update: ${updates.image}`)
          const result = await imageService.downloadAndStoreImageFromUrl(updates.image)

          // Replace external URL with processed local image data
          updates.image = result.url
          updates.imageSizes = result.sizes
          updates.blurDataUrl = result.blurDataUrl

          logger.debug(`Image processing complete: ${updates.image}`)
        } catch (error) {
          logger.warn(`Failed to process external image during recipe update:`, error)
          // Continue with update using original URL if processing fails
        }
      }

      const normalizedUpdateLanguage = updates.language !== undefined
        ? updates.language?.trim().toLowerCase()
        : undefined
      if (updates.language !== undefined) {
        if (!normalizedUpdateLanguage || !isSupportedLanguage(normalizedUpdateLanguage)) {
          throw createError(
            `A valid recipe language is required. Supported codes: ${SUPPORTED_LANGUAGE_CODES.join(', ')}`,
            400
          )
        }
      }

      const normalizedExistingLanguage = existingRecipe.language?.trim().toLowerCase()
      const effectiveLanguage = normalizedUpdateLanguage ?? normalizedExistingLanguage

      if (!effectiveLanguage || !isSupportedLanguage(effectiveLanguage)) {
        throw createError(
          `A valid recipe language is required. Supported codes: ${SUPPORTED_LANGUAGE_CODES.join(', ')}`,
          400
        )
      }

      updates.language = effectiveLanguage

      const updatedRecipe = await recipeModel.update(id, updates, { userId: user?.id, householdId: user?.householdId })
      await hideUnviewableSource(updatedRecipe, user)
      res.json({ recipe: updatedRecipe })
    } catch (error) {
      next(error)
    }
  },

  async deleteRecipe(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const { id } = req.params

      const existingRecipe = await recipeModel.findById(id)
      if (!existingRecipe) {
        throw createError('Recipe not found', 404)
      }

      // Check authorization: user must own the recipe or it must be in their household
      const canEdit = await authorizationService.canEditRecipe(
        user,
        existingRecipe.userId,
        existingRecipe.householdId
      )

      if (!canEdit) {
        throw createError('You do not have permission to delete this recipe', 403)
      }

      await recipeModel.delete(id)
      res.status(204).send()
    } catch (error) {
      next(error)
    }
  },

  async scrapeRecipe(req: Request, res: Response, next: NextFunction) {
    try {
  const { url, targetLanguage, additionalContext, includePageText = true }: ScrapeRecipeRequest = req.body

      if (!url?.trim()) {
        throw createError('URL is required', 400)
      }

      // Validate URL format
      try {
        new URL(url)
      } catch {
        throw createError('Invalid URL format', 400)
      }

      // Test mode for demonstration - return mock data for test URLs
      if (url.includes('test-recipe-demo')) {
        const mockData = {
          name: 'Demo Seafood Boil Crackers',
          description: 'Delicious crackers perfect for seafood boils with a spicy kick.',
          ingredients: ['1 sleeve saltine crackers', '1/2 cup butter', '1 packet ranch dressing mix', '1 tsp garlic powder', '1 tsp cayenne pepper', '1 tsp paprika'],
          instructions: ['Preheat oven to 250°F', 'Break crackers into bite-sized pieces', 'Melt butter and mix with seasonings', 'Toss crackers with seasoned butter', 'Spread on baking sheet', 'Bake for 15-20 minutes, stirring every 5 minutes'],
          image: 'https://example.com/seafood-crackers.jpg',
          sourceUrl: url,
          prepTimeMinutes: 10,
          servings: 6
        }
        return res.json({ recipeData: mockData })
      }

      // Scrape recipe data using Python scraper
      const scrapedData = await scraperService.scrapeRecipe(url)

      logger.debug('Scraper raw data:', JSON.stringify(scrapedData, null, 2))

      if (!scrapedData) {
        throw createError('No recipe data found at the provided URL', 404, 'SOURCE_NO_RECIPE')
      }

      const ingredients = normalizeArray(scrapedData.ingredients)

      // Transform scraped data to our format
      // Instructions may come as string or array; normalize to array of steps
      const instructions = normalizeInstructions(normalizeArray(scrapedData.instructions))

      // Process external image URL - download and optimize it locally
      let imageData: any = {}
      if (scrapedData.image) {
        try {
          const result = await imageService.downloadAndStoreImageFromUrl(scrapedData.image)
          imageData = {
            image: result.url,
            imageSizes: result.sizes,
            blurDataUrl: result.blurDataUrl
          }
          logger.debug(`Image processing: ${scrapedData.image} -> ${result.url}`)
        } catch (error) {
          logger.warn(`Failed to process external image for recipe scraping:`, error)
          // Keep original URL as fallback
          imageData = { image: scrapedData.image }
        }
      }

      let formattedPageText: string | null = null
      let parsedDataFromGemini: {
        name?: string
        description?: string
        ingredients?: string[]
        instructions?: string[]
        prepTimeMinutes?: number
        cookTimeMinutes?: number
        totalTimeMinutes?: number
        servings?: number
        image?: string
        language?: string
      } | null = null

      // Check if scraper returned an error
      if (scrapedData.error) {
        throw createError(`Failed to scrape recipe: ${scrapedData.error}`, 400)
      }

      // Only call Gemini if the scraper successfully returned recipe data
      const hasValidScrapedData = ingredients.length > 0 && instructions.length > 0

      if (hasValidScrapedData) {
        const rawRecipeText = buildRecipeTextFromScrape(scrapedData, ingredients, instructions)
        const pageText =
          includePageText !== false && typeof scrapedData.pageText === 'string'
            ? withSiteSummary(scrapedData.pageText, scrapedData.description)
            : ''

        if (rawRecipeText.trim().length > 0) {
          // Parse the recipe and format the source page text in parallel (separate Gemini calls)
          const [parseResult, formatResult] = await Promise.allSettled([
            recipeAiService.parseRecipeText(rawRecipeText, targetLanguage, additionalContext),
            pageText
              ? recipeAiService.formatPageText(pageText, scrapedData.name || '', targetLanguage)
              : Promise.resolve('')
          ])

          if (parseResult.status === 'fulfilled') {
            parsedDataFromGemini = parseResult.value
            logger.debug('Gemini parsed recipe data:', JSON.stringify(parsedDataFromGemini, null, 2))
          } else {
            logger.warn('Gemini enhancement for scraped recipe failed:', parseResult.reason)
          }

          if (formatResult.status === 'fulfilled') {
            const formatted = formatResult.value?.trim()
            if (formatted && formatted.length >= MIN_FORMATTED_PAGE_TEXT) {
              formattedPageText = formatted
            }
          } else {
            logger.warn('Gemini page text formatting failed:', formatResult.reason)
          }
        }
      } else {
        throw createError('No recipe data found at the provided URL. The scraper could not extract ingredients or instructions.', 404, 'SOURCE_NO_RECIPE')
      }

      const transformedData = {
        name: cleanTitle(parsedDataFromGemini?.name?.trim() || scrapedData.name || 'Imported Recipe'),
        description: cleanDescription(
          formattedPageText || parsedDataFromGemini?.description?.trim() || scrapedData.description || 'Recipe imported from web'
        ),
        ingredients:
          parsedDataFromGemini?.ingredients?.length
            ? parsedDataFromGemini.ingredients
            : ingredients,
        instructions:
          parsedDataFromGemini?.instructions?.length
            ? parsedDataFromGemini.instructions
            : instructions,
        ...imageData,
        sourceUrl: cleanSourceUrl(url),
        prepTimeMinutes:
          parsedDataFromGemini?.prepTimeMinutes ?? scrapedData.prepTimeMinutes ?? undefined,
        cookTimeMinutes:
          parsedDataFromGemini?.cookTimeMinutes ?? scrapedData.cookTimeMinutes ?? undefined,
        totalTimeMinutes:
          parsedDataFromGemini?.totalTimeMinutes ?? scrapedData.totalTimeMinutes ?? undefined,
        servings:
          parsedDataFromGemini?.servings ?? parseServings(scrapedData.yields),
        language: parsedDataFromGemini?.language ?? (scrapedData.language as string | undefined),
        originalScrapedData: JSON.stringify(scrapedData),
        importAdditionalContext: additionalContext
      }

      res.json({ recipeData: transformedData })
    } catch (error) {
      // Handle specific scraper errors
      if (error instanceof Error) {
        // Already classified (e.g. SOURCE_NO_RECIPE thrown above)
        if ((error as any).code) {
          return next(error)
        }
        const failure = classifyScrapeFailure(error.message)
        if (failure === 'SOURCE_UNSUPPORTED') {
          throw createError('This website is not currently supported by the recipe scraper. Try using the "Text" or "Image" import options instead.', 400, failure)
        }
        if (failure === 'SOURCE_NO_RECIPE') {
          throw createError('No recipe data found at the provided URL. The page does not contain a recipe.', 404, failure)
        }
        if (failure === 'SOURCE_BLOCKED') {
          throw createError('The website blocked the request. Try the "Text" or "Image" import options instead.', 400, failure)
        }
        if (failure === 'SOURCE_NOT_FOUND') {
          throw createError('Recipe not found at the provided URL', 404, failure)
        }
        if (failure === 'SOURCE_UNREACHABLE') {
          throw createError('Unable to reach the website. Please check the URL and try again.', 500, failure)
        }
        // Check for recipe-scrapers specific errors
        if (error.message.includes('recipe-scrapers')) {
          // Extract the actual error message from the scraper output
          const match = error.message.match(/exception: (.+?)(?:\n|$)/)
          if (match) {
            throw createError(`Scraper error: ${match[1]}`, 400)
          }
        }
      }
      next(error)
    }
  },

  async parseTextRecipeGemini(req: Request, res: Response, next: NextFunction) {
    try {
  const { text, targetLanguage, additionalContext }: ParseTextRecipeRequest & { targetLanguage?: string; additionalContext?: string } = req.body

      if (!text?.trim()) {
        throw createError('Recipe text is required', 400)
      }

      // Parse the text using Gemini
  const parsedData = await recipeAiService.parseRecipeText(text, targetLanguage, additionalContext)

      // Transform to match scraper response format
      const transformedData = {
        name: parsedData.name,
        description: parsedData.description,
        ingredients: parsedData.ingredients,
        instructions: parsedData.instructions,
        prepTimeMinutes: parsedData.prepTimeMinutes,
        cookTimeMinutes: parsedData.cookTimeMinutes,
        totalTimeMinutes: parsedData.totalTimeMinutes,
        servings: parsedData.servings,
        image: parsedData.image,
        sourceUrl: undefined, // No source URL for text input
        language: parsedData.language,
        originalTextInput: text,
        importAdditionalContext: additionalContext
      }

      res.json({ recipeData: transformedData })
    } catch (error) {
      // Handle Gemini specific errors
      if (error instanceof Error) {
        if (error.message.includes('API key')) {
          throw createError('Gemini API configuration error', 500)
        }
        if (isAiRateLimit(error)) {
          throw createError('Gemini service temporarily unavailable. Please try again later.', 429)
        }
        if (error instanceof AiUnavailableError) {
          throw createError(error.message, 503)
        }
        if (error.message.includes('Missing required recipe fields')) {
          throw createError('Unable to extract recipe data from the provided text. Please ensure the text contains recipe information.', 400)
        }
      }
      next(error)
    }
  },

  async enhanceRecipe(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params
      const user = req.user as User | undefined

      // Get the existing recipe (built for the caller, so canEdit is right in the responses)
      const recipe = await recipeModel.findById(id, user?.id, user?.householdId)
      if (!recipe) {
        throw createError('Recipe not found', 404)
      }

      // Generating/regenerating chef's notes modifies the recipe: editors only
      // (test mode has no user and skips authorization, like updateRecipe)
      if (user) {
        const canEdit = await authorizationService.canEditRecipe(user, recipe.userId, recipe.householdId)
        if (!canEdit) {
          throw createError('You do not have permission to enhance this recipe', 403)
        }
      }

      // Check if recipe already has AI enhanced notes
      const force = req.query.force === 'true'
      if (recipe.aiEnhancedNotes && !force) {
        await hideUnviewableSource(recipe, user)
        return res.json({
          message: 'Recipe already has AI enhanced notes',
          recipe: recipe
        })
      }

      // Prepare recipe data for enhancement
      const recipeData = {
        name: recipe.name,
        description: recipe.description,
        ingredients: Array.isArray(recipe.ingredients) && recipe.ingredients.length > 0
          ? typeof recipe.ingredients[0] === 'string'
            ? recipe.ingredients as string[]
            : (recipe.ingredients as IngredientCategory[]).flatMap((cat) => cat.items || [])
          : [],
        instructions: recipe.instructions,
        prepTimeMinutes: recipe.prepTimeMinutes,
        cookTimeMinutes: recipe.cookTimeMinutes,
        servings: recipe.servings,
        language: recipe.language
      }

      // Generate AI enhancement
      const enhancementData = await recipeEnhancementService.enhanceRecipe(recipeData)

      // Store the enhancement as JSON string
      // Normalize to the v2 schema and stamp the real generation time
      const generatedAt = new Date().toISOString()
      const notes = normalizeChefNotes(enhancementData)
      const enhancementJson = JSON.stringify(notes ? { ...notes, generatedAt } : { ...enhancementData, generatedAt })
      const updatedRecipe = await recipeModel.updateAiEnhancedNotes(id, enhancementJson, { userId: user?.id, householdId: user?.householdId })

      await hideUnviewableSource(updatedRecipe, user)
      res.json({
        message: 'Recipe enhanced successfully',
        recipe: updatedRecipe
      })
    } catch (error) {
      // Handle enhancement specific errors
      if (error instanceof Error) {
        if (error.message.includes('API key')) {
          throw createError('AI enhancement service configuration error', 500)
        }
        if (isAiRateLimit(error)) {
          throw createError('AI enhancement service temporarily unavailable. Please try again later.', 429)
        }
        if (error instanceof AiUnavailableError) {
          throw createError(error.message, 503)
        }
      }
      next(error)
    }
  },

  async getAllTags(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      const rawScope = req.query.scope
      const scope = parseScope(rawScope, user ? 'my' : 'public')
      // Only tags of recipes this viewer could list in that scope
      const tags = await recipeModel.getAllTags({ userId: user?.id, householdId: user?.householdId, scope })
      res.json({ tags })
    } catch (error) {
      next(error)
    }
  },

  async parseImageRecipe(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        throw createError('Image file is required', 400)
      }

      const { targetLanguage } = req.body

      // Decode HEIC once; storing and AI parsing both work from the resulting JPEG
      const jpeg = await imageService.toJpegIfHeic(req.file.buffer, req.file.originalname)
      const imageName = jpeg === req.file.buffer ? req.file.originalname : 'upload.jpg'
      const storedImage = await imageService.storeImage(jpeg, imageName)

      // Parse the image directly using Gemini Vision to create a recipe
      const parsedData = await recipeAiService.parseRecipeFromImage(jpeg, targetLanguage, imageName)

      // Transform to match expected response format
      const transformedData = {
        name: parsedData.name,
        description: parsedData.description,
        ingredients: parsedData.ingredients,
        instructions: parsedData.instructions,
        prepTimeMinutes: parsedData.prepTimeMinutes,
        cookTimeMinutes: parsedData.cookTimeMinutes,
        totalTimeMinutes: parsedData.totalTimeMinutes,
        servings: parseServings(parsedData.servings?.toString()),
        image: storedImage.url,
        imageSizes: storedImage.sizes,
        language: parsedData.language
      }

      res.json({
        recipeData: transformedData
      })
    } catch (error) {
      // Handle Gemini vision specific errors
      if (error instanceof Error) {
        if (error.message.includes('API key')) {
          throw createError('Gemini API configuration error', 500)
        }
        if (isAiRateLimit(error)) {
          throw createError('Gemini service temporarily unavailable. Please try again later.', 429)
        }
        if (error instanceof AiUnavailableError) {
          throw createError(error.message, 503)
        }
        if (error.message.includes('Missing required recipe fields')) {
          throw createError('Unable to extract recipe data from the image. Please ensure the image contains clear recipe information.', 400)
        }
        if (error.message.includes('Image buffer is required')) {
          throw createError('Invalid image file. Please upload a valid image.', 400)
        }
      }
      next(error)
    }
  },

  async uploadImage(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        throw createError('Image file is required', 400)
      }

      const storedImage = await imageService.storeImage(req.file.buffer, req.file.originalname)

      res.json({
        imageUrl: storedImage.url,
        imageSizes: storedImage.sizes
      })
    } catch (error) {
      // Handle image upload specific errors
      if (error instanceof Error) {
        if (error.message.includes('Image file is required')) {
          throw createError('Invalid image file. Please upload a valid image.', 400)
        }
      }
      next(error)
    }
  },

  async deleteImage(req: Request, res: Response, next: NextFunction) {
    try {
      const { filename } = req.params

      if (!isValidImageFilename(filename)) {
        throw createError('Invalid filename provided', 400)
      }

      const user = req.user as User | undefined
      if (!user && process.env.NODE_ENV !== 'test') {
        throw createError('Authentication required', 401)
      }

      // If any recipe references this image, the caller must be able to edit all of them
      const imageBase = filename.replace(/(?:_(?:small|medium))?\.[^.]+$/, '')
      const referencing = await recipeModel.findByImageBase(imageBase, user?.id, user?.householdId)
      if (referencing.some(r => !r.canEdit)) {
        throw createError('You do not have permission to delete this image', 403)
      }

      // Delete the image file
      await imageService.deleteImage(filename)

      res.status(204).send()
    } catch (error) {
      // Handle image deletion specific errors
      if (error instanceof Error) {
        if (error.message.includes('Filename is required')) {
          throw createError('Invalid filename provided', 400)
        }
      }
      next(error)
    }
  },

  // Check if recipe name exists in public recipes
  async checkRecipeName(req: Request, res: Response, next: NextFunction) {
    try {
      const { name } = req.query
      const { excludeId } = req.query

      if (!name || typeof name !== 'string') {
        throw createError('Recipe name is required', 400)
      }

      const exists = await recipeModel.checkPublicNameExists(
        name.trim(),
        excludeId as string || undefined
      )

      res.json({
        exists,
        message: exists ? 'A public recipe with this name already exists' : 'Name is available'
      })
    } catch (error) {
      next(error)
    }
  },

  // Copy a recipe to user's collection
  async copyRecipe(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const { id } = req.params
      const { shareToken } = req.body

      // Verify the source recipe exists and is accessible (shareToken: copying from a share link)
      const sourceAccess = await recipeModel.getAccessInfo(id)
      if (!sourceAccess) {
        throw createError('Recipe not found', 404)
      }
      if (!(await authorizationService.canViewRecipe(user, sourceAccess, shareToken))) {
        throw createError('You cannot copy this recipe', 403)
      }

      // Your own or a housemate's recipe: a plain duplicate, as many as you like
      if (sourceAccess.userId === user.id || await authorizationService.userHasHouseholdAccess(user, sourceAccess.userId, sourceAccess.householdId)) {
        const source = await recipeModel.findById(id)
        if (!source) {
          throw createError('Recipe not found', 404)
        }
        const recipe = await recipeModel.copyRecipe(id, user, `${source.name} (Copy)`)
        return void res.status(201).json({ recipe, alreadySaved: false })
      }

      // Someone else's recipe: one private copy per household
      const { recipe, alreadySaved } = await recipeModel.saveRecipe(id, user)
      res.status(alreadySaved ? 200 : 201).json({ recipe, alreadySaved })
    } catch (error) {
      next(error)
    }
  }
}