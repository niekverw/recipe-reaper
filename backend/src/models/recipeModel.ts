import { randomUUID } from 'crypto'
import { normalizeStoredChefNotes } from '../utils/chefNotes'
import { PostgreSQLDatabase } from './database-pg'
import { Recipe, CreateRecipeRequest, UpdateRecipeRequest, RecipeFilters, IngredientCategory } from '../types/recipe'
import { ingredientParser } from '../utils/ingredientParser'
import { IngredientCategoryParser } from '../utils/ingredientCategoryParser'
import { TagHelper } from '../utils/tagHelper'
import { cleanDescription, cleanSourceUrl } from '../utils/recipeCleanup'

// Database row interface (snake_case)
interface RecipeRow {
  id: string
  name: string
  description: string
  prep_time_minutes: number
  cook_time_minutes: number | null
  total_time_minutes: number | null
  servings: number
  ingredients: string
  instructions: string
  image: string | null
  image_sizes: string | null
  blur_data_url?: string | null
  source_url: string | null
  is_public: boolean
  ai_enhanced_notes: string | null
  ai_notes_stale?: boolean | null
  tags: string | null
  user_id: string | null
  household_id: string | null
  original_scraped_data: string | null
  original_text_input: string | null
  import_additional_context: string | null
  language: string | null
  copied_from?: string | null
  copied_from_name?: string | null  // joined in findById
  share_token?: string | null
  created_at: string
  updated_at: string
  is_household_member?: boolean  // Computed field to check if creator is in user's household
}

function rowToRecipe(row: RecipeRow, currentUserId?: string, currentHouseholdId?: string): Recipe {
  const parsedIngredients = JSON.parse(row.ingredients)
  const parsedTags = row.tags ? JSON.parse(row.tags) : []
  const parsedImageSizes = row.image_sizes ? JSON.parse(row.image_sizes) : undefined

  // Compute canEdit permission
  let canEdit = false
  if (currentUserId) {
    // User owns the recipe
    if (row.user_id === currentUserId) {
      canEdit = true
    }
    // Recipe is assigned to user's household
    else if (currentHouseholdId && row.household_id === currentHouseholdId) {
      canEdit = true
    }
    // Recipe creator is a household member
    else if (row.is_household_member) {
      canEdit = true
    }
  }

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    prepTimeMinutes: row.prep_time_minutes,
    cookTimeMinutes: row.cook_time_minutes || undefined,
    totalTimeMinutes: row.total_time_minutes || undefined,
    servings: row.servings,
    ingredients: parsedIngredients,
    instructions: JSON.parse(row.instructions),
    image: row.image || undefined,
    imageSizes: parsedImageSizes,
    blurDataUrl: row.blur_data_url || undefined,
    sourceUrl: row.source_url || undefined,
    isPublic: row.is_public === true,
    aiEnhancedNotes: row.ai_enhanced_notes ? normalizeStoredChefNotes(row.ai_enhanced_notes) : undefined,
    aiNotesStale: row.ai_notes_stale === true,
    tags: parsedTags,
    userId: row.user_id || undefined,
    householdId: row.household_id || undefined,
    originalScrapedData: row.original_scraped_data || undefined,
    originalTextInput: row.original_text_input || undefined,
    importAdditionalContext: row.import_additional_context || undefined,
    language: row.language || undefined,
    copiedFrom: row.copied_from || undefined,
    copiedFromName: row.copied_from_name || undefined,
    // Only editors (owner/household) get the share token, to build "anyone with the link" share URLs
    shareToken: canEdit && row.share_token ? row.share_token : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    canEdit
  }
}

// Whitelisted ORDER BY expressions (never interpolate user input); `id` is a stable tiebreaker
const SORT_ORDER: Record<string, string> = {
  name: 'recipes.name ASC, recipes.id',
  time: 'COALESCE(recipes.total_time_minutes, recipes.prep_time_minutes) ASC, recipes.id',
  servings: 'recipes.servings ASC, recipes.id',
  recent: 'recipes.created_at DESC, recipes.id'
}

// Columns needed for the lightweight tile ("summary") payload
const SUMMARY_COLUMNS = [
  'id', 'name', 'description', 'image', 'image_sizes', 'blur_data_url', 'tags', 'is_public', 'user_id', 'household_id',
  'prep_time_minutes', 'cook_time_minutes', 'total_time_minutes', 'servings', 'created_at', 'updated_at'
].map(c => `recipes.${c}`).join(', ')

function computeCanEdit(row: RecipeRow, currentUserId?: string, currentHouseholdId?: string): boolean {
  if (!currentUserId) return false
  if (row.user_id === currentUserId) return true
  if (currentHouseholdId && row.household_id === currentHouseholdId) return true
  return row.is_household_member === true
}

function rowToSummary(row: RecipeRow, currentUserId?: string, currentHouseholdId?: string): Recipe {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    image: row.image || undefined,
    imageSizes: row.image_sizes ? JSON.parse(row.image_sizes) : undefined,
    blurDataUrl: row.blur_data_url || undefined,
    tags: row.tags ? JSON.parse(row.tags) : [],
    isPublic: row.is_public === true,
    userId: row.user_id || undefined,
    householdId: row.household_id || undefined,
    prepTimeMinutes: row.prep_time_minutes,
    cookTimeMinutes: row.cook_time_minutes || undefined,
    totalTimeMinutes: row.total_time_minutes || undefined,
    servings: row.servings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    canEdit: computeCanEdit(row, currentUserId, currentHouseholdId)
  } as Recipe
}

/** The fields needed to decide whether someone may view a recipe (see authorizationService.canViewRecipe). */
export interface RecipeAccessInfo {
  isPublic: boolean
  userId?: string
  householdId?: string
  shareToken?: string
}

export const recipeModel = {
  async getAccessInfo(id: string): Promise<RecipeAccessInfo | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<Pick<RecipeRow, 'is_public' | 'user_id' | 'household_id' | 'share_token'>>(
      'SELECT is_public, user_id, household_id, share_token FROM recipes WHERE id = $1',
      [id]
    )
    if (!row) return null
    return {
      isPublic: row.is_public === true,
      userId: row.user_id || undefined,
      householdId: row.household_id || undefined,
      shareToken: row.share_token || undefined
    }
  },

  // Builds the shared WHERE clause (and params) used by both the page query and the COUNT query.
  // When includeHouseholdParam is true, $1 is reserved for householdId (used by the SELECT's is_household_member).
  _buildWhere(filters: RecipeFilters): { where: string; params: any[] } {
    let sql = ' WHERE 1=1'
    const params: any[] = []
    if (filters.householdId) {
      params.push(filters.householdId)
    }

    const scope = filters.scope ?? 'all' // unknown values hit the fail-closed branch below
    // Simplified 2-level privacy: private (personal + household) vs public
    if (filters.friendHouseholdId) {
      // A friend's page: recipes of the household's members that are shareable. Today only public ones are;
      // private recipes must never match here.
      sql += ` AND recipes.is_public = true AND recipes.user_id IN (SELECT id FROM users WHERE household_id = $${params.length + 1})`
      params.push(filters.friendHouseholdId)
    } else if (scope === 'my' && filters.userId) {
      if (filters.householdId) {
        const userParamIndex = params.length + 1
        // householdId is already params[0], so reference $1
        sql += ` AND (
          recipes.user_id = $${userParamIndex}
          OR recipes.household_id = $1
          OR recipes.user_id IN (
            SELECT id FROM users WHERE household_id = $1
          )
        )`
        params.push(filters.userId)
      } else {
        sql += ` AND user_id = $${params.length + 1}`
        params.push(filters.userId)
      }
    } else if (scope === 'public') {
      // Only public recipes
      sql += ' AND is_public = true'
    } else if (scope === 'all' && filters.userId) {
      if (filters.householdId) {
        const userParamIndex = params.length + 1
        // householdId is already params[0], so reference $1
        sql += ` AND (
          recipes.user_id = $${userParamIndex}
          OR recipes.household_id = $1
          OR recipes.user_id IN (
            SELECT id FROM users WHERE household_id = $1
          )
          OR recipes.is_public = true
        )`
        params.push(filters.userId)
      } else {
        sql += ` AND (user_id = $${params.length + 1} OR is_public = true)`
        params.push(filters.userId)
      }
    } else {
      // Unauthenticated users, or any unknown/unmatched scope: fail closed to public only
      sql += ' AND is_public = true'
    }

    // Add search filter
    if (filters.search) {
      sql += ` AND (name ILIKE $${params.length + 1} ESCAPE '\\' OR description ILIKE $${params.length + 2} ESCAPE '\\')`
      const searchTerm = `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`
      params.push(searchTerm, searchTerm)
    }

    // Add explicit public filter (overrides scope if set)
    if (filters.isPublic !== undefined) {
      sql += ` AND is_public = $${params.length + 1}`
      params.push(filters.isPublic)
    }

    // Only recipes created by the current user
    if (filters.mine && filters.userId) {
      sql += ` AND recipes.user_id = $${params.length + 1}`
      params.push(filters.userId)
    }

    // Add tag filter
    if (filters.tags && filters.tags.length > 0) {
      // Check if the JSON array contains any of the provided tags
      sql += ` AND tags::jsonb ?| $${params.length + 1}`
      params.push(TagHelper.normalizeTags(filters.tags))
    }

    return { where: sql, params }
  },

  async findPage(
    filters: RecipeFilters = {},
    summary = false
  ): Promise<{ recipes: Recipe[]; total: number }> {
    const db = PostgreSQLDatabase.getInstance()
    const { where, params } = this._buildWhere(filters)

    // Count (ignores limit/offset). Only bind params actually referenced.
    // $1 (householdId) may be unreferenced for some scopes; pin its type so Postgres accepts it.
    const countWhere = filters.householdId ? `${where} AND $1::text IS NOT NULL` : where
    const countRow = await db.get<{ count: string }>(
      `SELECT COUNT(*) AS count FROM recipes${countWhere}`,
      params
    )
    const total = countRow ? parseInt(countRow.count, 10) : 0

    const columns = summary ? SUMMARY_COLUMNS : 'recipes.*'
    let selectClause = `SELECT ${columns}`
    if (filters.householdId) {
      selectClause += `,
        (recipes.user_id IN (
          SELECT id FROM users WHERE household_id = $1
        )) as is_household_member`
    }

    const sortKey = filters.sortBy && Object.prototype.hasOwnProperty.call(SORT_ORDER, filters.sortBy) ? filters.sortBy : 'recent'
    const orderBy = SORT_ORDER[sortKey]
    const pageParams = [...params]
    let sql = `${selectClause} FROM recipes${where} ORDER BY ${orderBy}`

    if (filters.limit) {
      sql += ` LIMIT $${pageParams.length + 1}`
      pageParams.push(Math.min(Math.max(Math.floor(filters.limit), 1), 100))
    }
    if (filters.offset) {
      sql += ` OFFSET $${pageParams.length + 1}`
      pageParams.push(Math.max(Math.floor(filters.offset), 0))
    }

    const rows = await db.all<RecipeRow>(sql, pageParams)
    const recipes = rows.map(row =>
      summary
        ? rowToSummary(row, filters.userId, filters.householdId)
        : rowToRecipe(row, filters.userId, filters.householdId)
    )
    return { recipes, total }
  },

  async findAll(filters: RecipeFilters = {}): Promise<Recipe[]> {
    return (await this.findPage(filters)).recipes
  },

  async findById(id: string, userId?: string, householdId?: string): Promise<Recipe | null> {
    const db = PostgreSQLDatabase.getInstance()

    let sql = 'SELECT recipes.*, src.name AS copied_from_name'
    const params: any[] = []

    if (householdId) {
      sql += `,
        (recipes.user_id IN (
          SELECT id FROM users WHERE household_id = $1
        )) as is_household_member`
      params.push(householdId)
    }

    sql += ' FROM recipes LEFT JOIN recipes src ON src.id = recipes.copied_from WHERE recipes.id = $' + (params.length + 1)
    params.push(id)

    const row = await db.get<RecipeRow>(sql, params)
    return row ? rowToRecipe(row, userId, householdId) : null
  },

  /** Recipes whose image or image_sizes reference the given upload UUID (with canEdit for the caller). */
  async findByImageBase(imageBase: string, userId?: string, householdId?: string): Promise<Recipe[]> {
    const db = PostgreSQLDatabase.getInstance()
    const params: any[] = []
    let sql = 'SELECT recipes.*'
    if (householdId) {
      sql += `, (recipes.user_id IN (SELECT id FROM users WHERE household_id = $1)) as is_household_member`
      params.push(householdId)
    }
    sql += ` FROM recipes WHERE recipes.image LIKE $${params.length + 1} OR recipes.image_sizes LIKE $${params.length + 1}`
    params.push(`%${imageBase}%`)
    const rows = await db.all<RecipeRow>(sql, params)
    return rows.map(row => rowToRecipe(row, userId, householdId))
  },

  async checkPublicNameExists(name: string, excludeId?: string): Promise<boolean> {
    const db = PostgreSQLDatabase.getInstance()
    let sql = 'SELECT COUNT(*) as count FROM recipes WHERE name = $1 AND is_public = true'
    const params: any[] = [name.trim()]

    if (excludeId) {
      sql += ' AND id != $2'
      params.push(excludeId)
    }

    const result = await db.get<{ count: number }>(sql, params)
    return (result?.count || 0) > 0
  },

  async create(data: CreateRecipeRequest): Promise<Recipe> {
    const db = PostgreSQLDatabase.getInstance()
    const id = randomUUID()
    const now = new Date().toISOString()

    // Process ingredients - convert to categorized format
    const processedIngredients = IngredientCategoryParser.parseIngredientsFromMixed(data.ingredients)

    // Get flat ingredient list for validation and auto-inference
    const flatIngredients = IngredientCategoryParser.getAllIngredients(processedIngredients)

    // Validate ingredients using parser
    const { valid: validIngredients, invalid: invalidIngredients } = ingredientParser.validateIngredients(flatIngredients)

    if (invalidIngredients.length > 0) {
      console.warn('Some ingredients could not be parsed:', invalidIngredients)
    }

    // Normalize tags before storing
    const normalizedTags = data.tags ? TagHelper.normalizeTags(data.tags) : []

    // Auto-infer values if not provided
    const prepTimeMinutes = data.prepTimeMinutes || this.inferPrepTime(data.instructions, flatIngredients)
    const servings = data.servings || this.inferServings(flatIngredients)

    // Simplified 2-level privacy logic
    let isPublic = data.isPublic !== false // Default to true unless explicitly false
    let householdId = null

    if (!isPublic && data.userId) {
      // Private recipe: use household if user has one, otherwise personal
      householdId = data.householdId || null
    }

    // Auto-switch to private if name exists publicly (only for public recipes)
    if (isPublic && await this.checkPublicNameExists(data.name)) {
      isPublic = false
      householdId = data.householdId || null
    }

    const normalizedLanguage = data.language ? data.language.trim().toLowerCase() : null

    const sql = `
      INSERT INTO recipes (
        id, name, description, prep_time_minutes, cook_time_minutes, total_time_minutes, servings,
        ingredients, instructions, image, image_sizes, blur_data_url, source_url, is_public, user_id, household_id, copied_from, tags,
        original_scraped_data, original_text_input, import_additional_context, language,
        created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
    `

    const params = [
      id,
      data.name.trim(),
      cleanDescription(data.description.trim()),
      prepTimeMinutes,
      data.cookTimeMinutes || null,
      data.totalTimeMinutes || null,
      servings,
      JSON.stringify(processedIngredients),
      JSON.stringify(data.instructions),
      data.image || null,
      data.imageSizes ? JSON.stringify(data.imageSizes) : null,
      data.blurDataUrl || null,
      data.sourceUrl ? cleanSourceUrl(data.sourceUrl) : null,
      isPublic,
      data.userId || null,
      householdId,
      data.copiedFrom || null,
      JSON.stringify(normalizedTags),
      data.originalScrapedData || null,
      data.originalTextInput || null,
      data.importAdditionalContext || null,
      normalizedLanguage,
      now,
      now
    ]

    await db.run(sql, params)
    return this.findById(id) as Promise<Recipe>
  },

  async update(id: string, data: UpdateRecipeRequest): Promise<Recipe> {
    const db = PostgreSQLDatabase.getInstance()
    const now = new Date().toISOString()

    const updates: string[] = []
    const params: any[] = []

    if (data.name !== undefined) {
      updates.push(`name = $${params.length + 1}`)
      params.push(data.name.trim())
    }
    if (data.description !== undefined) {
      updates.push(`description = $${params.length + 1}`)
      params.push(cleanDescription(data.description.trim()))
    }
    if (data.prepTimeMinutes !== undefined) {
      updates.push(`prep_time_minutes = $${params.length + 1}`)
      params.push(data.prepTimeMinutes)
    }
    if (data.cookTimeMinutes !== undefined) {
      updates.push(`cook_time_minutes = $${params.length + 1}`)
      params.push(data.cookTimeMinutes)
    }
    if (data.totalTimeMinutes !== undefined) {
      updates.push(`total_time_minutes = $${params.length + 1}`)
      params.push(data.totalTimeMinutes)
    }
    if (data.servings !== undefined) {
      updates.push(`servings = $${params.length + 1}`)
      params.push(data.servings)
    }
    if (data.ingredients !== undefined) {
      // Process ingredients - convert to categorized format
      const processedIngredients = IngredientCategoryParser.parseIngredientsFromMixed(data.ingredients)

      updates.push(`ingredients = $${params.length + 1}`)
      params.push(JSON.stringify(processedIngredients))
    }
    if (data.instructions !== undefined) {
      updates.push(`instructions = $${params.length + 1}`)
      params.push(JSON.stringify(data.instructions))
    }
    if ('image' in data) {
      updates.push(`image = $${params.length + 1}`)
      params.push(data.image === '' || data.image === undefined ? null : data.image)
    }
    if ('imageSizes' in data) {
      updates.push(`image_sizes = $${params.length + 1}`)
      params.push(data.imageSizes ? JSON.stringify(data.imageSizes) : null)
    }
    if ('blurDataUrl' in data) {
      updates.push(`blur_data_url = $${params.length + 1}`)
      params.push(data.blurDataUrl || null)
    }
    if (data.sourceUrl !== undefined) {
      updates.push(`source_url = $${params.length + 1}`)
      params.push(data.sourceUrl ? cleanSourceUrl(data.sourceUrl) : null)
    }
    if (data.isPublic !== undefined) {
      updates.push(`is_public = $${params.length + 1}`)
      params.push(data.isPublic)
    }
    if (data.tags !== undefined) {
      updates.push(`tags = $${params.length + 1}`)
      const normalizedTags = TagHelper.normalizeTags(data.tags || [])
      params.push(JSON.stringify(normalizedTags))
    }
    if (data.language !== undefined) {
      updates.push(`language = $${params.length + 1}`)
      const normalizedLanguage = data.language ? data.language.trim().toLowerCase() : null
      params.push(normalizedLanguage)
    }
    if (data.originalScrapedData !== undefined) {
      updates.push(`original_scraped_data = $${params.length + 1}`)
      params.push(data.originalScrapedData || null)
      // A re-import changes the content the chef's notes were based on
      updates.push(`ai_notes_stale = (ai_enhanced_notes IS NOT NULL)`)
    }
    if (data.originalTextInput !== undefined) {
      updates.push(`original_text_input = $${params.length + 1}`)
      params.push(data.originalTextInput || null)
    }
    if (data.importAdditionalContext !== undefined) {
      updates.push(`import_additional_context = $${params.length + 1}`)
      params.push(data.importAdditionalContext || null)
    }

    updates.push(`updated_at = $${params.length + 1}`)
    params.push(now)
    params.push(id)

    const sql = `UPDATE recipes SET ${updates.join(', ')} WHERE id = $${params.length}`
    await db.run(sql, params)

    return this.findById(id) as Promise<Recipe>
  },

  async delete(id: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    await db.run('DELETE FROM recipes WHERE id = $1', [id])
  },

  async updateAiEnhancedNotes(id: string, enhancedNotes: string): Promise<Recipe> {
    const db = PostgreSQLDatabase.getInstance()
    const now = new Date().toISOString()

    await db.run(
      'UPDATE recipes SET ai_enhanced_notes = $1, ai_notes_stale = false, updated_at = $2 WHERE id = $3',
      [enhancedNotes, now, id]
    )

    return this.findById(id) as Promise<Recipe>
  },

  async getAllTags(): Promise<string[]> {
    const db = PostgreSQLDatabase.getInstance()
    const rows = await db.all<{ tags: string }>('SELECT DISTINCT tags FROM recipes WHERE tags IS NOT NULL AND tags != $1', ['[]'])

    const allTags = new Set<string>()

    rows.forEach((row: { tags: string }) => {
      if (row.tags) {
        try {
          const parsedTags = JSON.parse(row.tags)
          if (Array.isArray(parsedTags)) {
            parsedTags.forEach(tag => {
              if (typeof tag === 'string' && tag.trim()) {
                // Normalize the tag to ensure consistent capitalization
                const normalizedTag = TagHelper.normalizeTag(tag)
                if (normalizedTag) {
                  allTags.add(normalizedTag)
                }
              }
            })
          }
        } catch (e) {
          console.warn('Failed to parse tags from row:', row.tags)
        }
      }
    })

    return Array.from(allTags).sort()
  },

  // Helper methods for auto-inference using ingredient parser
  inferPrepTime(instructions: string[], ingredients: string[]): number {
    // Use ingredient parser for more sophisticated prep time estimation
    const ingredientPrepTime = ingredientParser.estimatePrepTimeFromIngredients(ingredients)

    // Also consider instruction complexity
    const instructionPrepTime = Math.max(instructions.length * 5, 10)

    // Take the higher of the two estimates
    return Math.max(ingredientPrepTime, instructionPrepTime)
  },

  inferServings(ingredients: string[]): number {
    // Use ingredient parser for better serving estimation
    return ingredientParser.estimateServingsFromIngredients(ingredients)
  },

  async copyRecipe(sourceId: string, userId: string, householdId?: string, name?: string): Promise<Recipe> {
    const sourceRecipe = await this.findById(sourceId)
    if (!sourceRecipe) {
      throw new Error('Source recipe not found')
    }

    // Image files are shared with the source (same URLs); they are never deleted on recipe delete
    const copyData: CreateRecipeRequest = {
      name: name ?? sourceRecipe.name,
      description: sourceRecipe.description,
      prepTimeMinutes: sourceRecipe.prepTimeMinutes,
      cookTimeMinutes: sourceRecipe.cookTimeMinutes,
      totalTimeMinutes: sourceRecipe.totalTimeMinutes,
      servings: sourceRecipe.servings,
      ingredients: sourceRecipe.ingredients,
      instructions: sourceRecipe.instructions,
      image: sourceRecipe.image,
      imageSizes: sourceRecipe.imageSizes,
      blurDataUrl: sourceRecipe.blurDataUrl,
      sourceUrl: sourceRecipe.sourceUrl,
      tags: sourceRecipe.tags,
      language: sourceRecipe.language,
      originalScrapedData: sourceRecipe.originalScrapedData,
      originalTextInput: sourceRecipe.originalTextInput,
      importAdditionalContext: sourceRecipe.importAdditionalContext,
      isPublic: false, // Copies are always private initially
      userId: userId,
      householdId: householdId,
      copiedFrom: sourceId
    }

    const created = await this.create(copyData)
    if (sourceRecipe.aiEnhancedNotes) {
      return this.updateAiEnhancedNotes(created.id, sourceRecipe.aiEnhancedNotes)
    }
    return created
  }
}
