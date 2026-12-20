import { createError } from '../middleware/errorHandler'
import { randomUUID } from 'crypto'
import { normalizeStoredChefNotes } from '../utils/chefNotes'
import { PostgreSQLDatabase } from './database-pg'
import { commentModel, commentImageUrl } from './commentModel'
import { commentPhotoService } from '../services/commentPhotoService'
import { friendshipModel } from './friendshipModel'
import { Recipe, CreateRecipeRequest, UpdateRecipeRequest, RecipeFilters, IngredientCategory, Visibility } from '../types/recipe'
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
  visibility: Visibility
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
  copied_from_username?: string | null  // joined in findById
  saved_recipe_id?: string | null  // summaries for a signed-in viewer
  author_username?: string | null  // feed summaries only, with the next three
  author_household_name?: string | null
  last_activity_at?: Date | string
  last_activity_kind?: 'recipe' | 'comment'
  share_token?: string | null
  created_at: string
  updated_at: string
  is_household_member?: boolean  // Computed field to check if creator is in user's household
}

// SQL: true when the recipe belongs to the household in `param`, i.e. its OWNER is a current member.
// recipes.household_id is never used (it goes stale when the owner leaves); only an ownerless recipe falls back to it.
const memberOfHouseholdSql = (param: string) =>
  `(recipes.user_id IN (SELECT id FROM users WHERE household_id = ${param}) OR (recipes.user_id IS NULL AND recipes.household_id = ${param}))`

// SQL: true when the recipe's owner is a current member of a household that is an accepted friend of the one in `param`
const friendOwnerSql = (param: string) => `recipes.user_id IN (
  SELECT id FROM users WHERE household_id IN (
    SELECT CASE WHEN household_a = ${param} THEN household_b ELSE household_a END FROM household_friendships
    WHERE status = 'accepted' AND (household_a = ${param} OR household_b = ${param})))`

const SAVED_COPY_SQL = `SELECT id FROM recipes WHERE copied_from = $1
    AND user_id IN (SELECT id FROM users WHERE id = $2 OR household_id = $3::text)
  ORDER BY created_at, id LIMIT 1`
// Pending saves per (household or user, recipe); see saveRecipe
const saveQueues = new Map<string, Promise<unknown>>()
const savedCopyParams = (sourceId: string, user: { id: string; householdId?: string }) => [sourceId, user.id, user.householdId ?? null]

function rowToRecipe(row: RecipeRow, currentUserId?: string, currentHouseholdId?: string): Recipe {
  const parsedIngredients = JSON.parse(row.ingredients)
  const parsedTags = row.tags ? JSON.parse(row.tags) : []
  const parsedImageSizes = row.image_sizes ? JSON.parse(row.image_sizes) : undefined

  const canEdit = computeCanEdit(row, currentUserId, currentHouseholdId)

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
    visibility: row.visibility,
    aiEnhancedNotes: row.ai_enhanced_notes ? normalizeStoredChefNotes(row.ai_enhanced_notes) : undefined,
    aiNotesStale: row.ai_notes_stale === true,
    tags: parsedTags,
    userId: row.user_id || undefined,
    householdId: row.household_id || undefined,
    // Raw import data may hold personal notes: editors only
    originalScrapedData: canEdit && row.original_scraped_data ? row.original_scraped_data : undefined,
    originalTextInput: canEdit && row.original_text_input ? row.original_text_input : undefined,
    importAdditionalContext: canEdit && row.import_additional_context ? row.import_additional_context : undefined,
    language: row.language || undefined,
    copiedFrom: row.copied_from || undefined,
    copiedFromName: row.copied_from_name || undefined,
    copiedFromUsername: row.copied_from_username || undefined,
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
  'id', 'name', 'description', 'image', 'image_sizes', 'blur_data_url', 'tags', 'visibility', 'user_id', 'household_id',
  'prep_time_minutes', 'cook_time_minutes', 'total_time_minutes', 'servings', 'created_at', 'updated_at'
].map(c => `recipes.${c}`).join(', ')

function computeCanEdit(row: RecipeRow, currentUserId?: string, currentHouseholdId?: string): boolean {
  if (!currentUserId) return false
  if (row.user_id === currentUserId) return true
  return Boolean(currentHouseholdId) && row.is_household_member === true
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
    visibility: row.visibility,
    userId: row.user_id || undefined,
    householdId: row.household_id || undefined,
    authorUsername: row.author_username || undefined,
    authorHouseholdName: row.author_household_name || undefined,
    lastActivityAt: row.last_activity_at ? new Date(row.last_activity_at).toISOString() : undefined,
    lastActivityType: row.last_activity_kind,
    savedRecipeId: (!computeCanEdit(row, currentUserId, currentHouseholdId) && row.saved_recipe_id) || undefined,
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
  visibility: Visibility
  userId?: string
  householdId?: string
  shareToken?: string
}

export const recipeModel = {
  async getAccessInfo(id: string): Promise<RecipeAccessInfo | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<Pick<RecipeRow, 'visibility' | 'user_id' | 'household_id' | 'share_token'>>(
      'SELECT visibility, user_id, household_id, share_token FROM recipes WHERE id = $1',
      [id]
    )
    if (!row) return null
    return {
      visibility: row.visibility,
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
    if (filters.friendHouseholdId) {
      // A friend's page: recipes of the household's members that are shared with friends. Private ones never match.
      sql += ` AND recipes.visibility IN ('friends', 'public') AND recipes.user_id IN (SELECT id FROM users WHERE household_id = $${params.length + 1})`
      params.push(filters.friendHouseholdId)
    } else if (scope === 'my' && filters.userId) {
      if (filters.householdId) {
        const userParamIndex = params.length + 1
        // householdId is already params[0], so reference $1
        sql += ` AND (recipes.user_id = $${userParamIndex} OR ${memberOfHouseholdSql('$1')})`
        params.push(filters.userId)
      } else {
        sql += ` AND user_id = $${params.length + 1}`
        params.push(filters.userId)
      }
    } else if (scope === 'friends') {
      // Shared by accepted friend households (the owner's current household). No household or no friends: nothing.
      if (filters.userId && filters.householdId) {
        sql += ` AND recipes.visibility IN ('friends', 'public') AND ${friendOwnerSql('$1')}`
      } else {
        sql += ' AND FALSE'
      }
    } else if (scope === 'feed') {
      // Friends and Public recipes of the viewer's own household and of accepted friend households (Private never)
      if (!filters.userId) {
        sql += ' AND FALSE'
      } else if (filters.householdId) {
        sql += ` AND recipes.visibility IN ('friends', 'public') AND (recipes.user_id = $${params.length + 1} OR ${memberOfHouseholdSql('$1')} OR ${friendOwnerSql('$1')})`
        params.push(filters.userId)
      } else {
        sql += ` AND recipes.visibility IN ('friends', 'public') AND recipes.user_id = $${params.length + 1}`
        params.push(filters.userId)
      }
    } else if (scope === 'public') {
      sql += " AND recipes.visibility = 'public'"
      // Signed in: what else is out there, so leave out the viewer's own household
      if (filters.userId) {
        sql += ` AND recipes.user_id IS DISTINCT FROM $${params.length + 1}`
        params.push(filters.userId)
        if (filters.householdId) sql += ` AND NOT COALESCE(${memberOfHouseholdSql('$1')}, FALSE)`
      }
    } else if (scope === 'all' && filters.userId) {
      if (filters.householdId) {
        const userParamIndex = params.length + 1
        sql += ` AND (recipes.user_id = $${userParamIndex} OR ${memberOfHouseholdSql('$1')} OR recipes.visibility = 'public')`
        params.push(filters.userId)
      } else {
        sql += ` AND (recipes.user_id = $${params.length + 1} OR recipes.visibility = 'public')`
        params.push(filters.userId)
      }
    } else {
      // Unauthenticated users, or any unknown/unmatched scope: fail closed to public only
      sql += " AND recipes.visibility = 'public'"
    }

    // Add search filter
    if (filters.search) {
      sql += ` AND (name ILIKE $${params.length + 1} ESCAPE '\\' OR description ILIKE $${params.length + 2} ESCAPE '\\')`
      const searchTerm = `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`
      params.push(searchTerm, searchTerm)
    }

    // Explicit visibility filter (narrows the scope further, never widens it)
    if (filters.visibility !== undefined) {
      sql += ` AND recipes.visibility = $${params.length + 1}`
      params.push(filters.visibility)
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
    const pageParams = [...params]
    // Feed: author, and the time and kind of the latest activity (recipe added or latest comment; edits do not count)
    const feed = summary && filters.scope === 'feed'
    if (feed) {
      selectClause += `, (SELECT username FROM users WHERE users.id = recipes.user_id) AS author_username,
        (SELECT h.name FROM users u JOIN households h ON h.id = u.household_id WHERE u.id = recipes.user_id) AS author_household_name,
        GREATEST(recipes.created_at AT TIME ZONE 'UTC', lc.last_comment_at) AS last_activity_at,
        CASE WHEN lc.last_comment_at > recipes.created_at AT TIME ZONE 'UTC' THEN 'comment' ELSE 'recipe' END AS last_activity_kind`
    }
    if (summary && filters.userId) {
      // Someone else's recipe: the household's saved copy, so tiles can say "In your recipes"
      const n = pageParams.length
      pageParams.push(filters.userId, filters.householdId ?? null)
      selectClause += `, (SELECT c.id FROM recipes c WHERE c.copied_from = recipes.id
        AND c.user_id IN (SELECT id FROM users WHERE id = $${n + 1} OR household_id = $${n + 2}::text)
        ORDER BY c.created_at, c.id LIMIT 1) AS saved_recipe_id`
    }
    if (filters.householdId) {
      selectClause += `, ${memberOfHouseholdSql('$1')} as is_household_member`
    }

    const sortKey = filters.sortBy && Object.prototype.hasOwnProperty.call(SORT_ORDER, filters.sortBy) ? filters.sortBy : 'recent'
    // recipes.id is the tiebreaker, so pages never repeat or skip a recipe
    const orderBy = feed ? 'last_activity_at DESC, recipes.id' : SORT_ORDER[sortKey]
    const from = feed
      ? 'recipes LEFT JOIN LATERAL (SELECT MAX(created_at) AS last_comment_at FROM recipe_comments WHERE recipe_id = recipes.id) lc ON TRUE'
      : 'recipes'
    let sql = `${selectClause} FROM ${from}${where} ORDER BY ${orderBy}`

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

  /** The feed page: summaries plus comment count and the latest two comments per recipe (two extra queries, no N+1). */
  async findFeedPage(filters: RecipeFilters): Promise<{ recipes: Recipe[]; total: number }> {
    const { recipes, total } = await this.findPage({ ...filters, scope: 'feed' }, true)
    const ids = recipes.map(r => r.id)
    const [counts, latest] = await Promise.all([commentModel.countsFor(ids), commentModel.latestFor(ids, 2)])
    const nameVisible = await friendshipModel.nameVisibleHouseholds(
      filters.householdId, [...latest.values()].flat().map(c => c.householdId))
    for (const r of recipes) {
      const comments = latest.get(r.id) ?? []
      r.commentCount = counts.get(r.id) ?? 0
      r.latestComments = comments.map(({ id, username, displayName, householdId, body, imageId, createdAt }) => ({
        id, username, ...(householdId && nameVisible.has(householdId) ? { displayName } : {}), body,
        ...(imageId ? { imageUrl: commentImageUrl(id) } : {}), createdAt
      }))
      // The newest comment has a photo: the feed shows this item as a photo post
      const newest = r.latestComments[r.latestComments.length - 1]
      if (r.lastActivityType === 'comment' && newest?.imageUrl) {
        r.lastActivityType = 'comment_photo'
        r.latestPhoto = { commentId: newest.id, username: newest.username, displayName: newest.displayName, body: newest.body, imageUrl: newest.imageUrl, createdAt: newest.createdAt }
      }
      r.lastActivityUsername = r.lastActivityType !== 'recipe' ? comments[comments.length - 1]?.username : r.authorUsername
    }
    return { recipes, total }
  },

  async findAll(filters: RecipeFilters = {}): Promise<Recipe[]> {
    return (await this.findPage(filters)).recipes
  },

  async findById(id: string, userId?: string, householdId?: string): Promise<Recipe | null> {
    const db = PostgreSQLDatabase.getInstance()

    let sql = 'SELECT recipes.*, src.name AS copied_from_name, (SELECT username FROM users WHERE users.id = src.user_id) AS copied_from_username'
    const params: any[] = []

    if (householdId) {
      sql += `, ${memberOfHouseholdSql('$1')} as is_household_member`
      params.push(householdId)
    }

    sql += ' FROM recipes LEFT JOIN recipes src ON src.id = recipes.copied_from WHERE recipes.id = $' + (params.length + 1)
    params.push(id)

    const row = await db.get<RecipeRow>(sql, params)
    return row ? rowToRecipe(row, userId, householdId) : null
  },

  /** Of the given upload UUIDs, those that some remaining recipe still references (friends' saved copies share files). */
  async referencedImageBases(bases: string[]): Promise<Set<string>> {
    if (bases.length === 0) return new Set()
    const db = PostgreSQLDatabase.getInstance()
    const rows = await db.all<{ image: string | null; image_sizes: string | null }>(
      'SELECT image, image_sizes FROM recipes WHERE image LIKE ANY($1) OR image_sizes LIKE ANY($1)',
      [bases.map(b => `%${b}%`)]
    )
    const text = rows.map(r => `${r.image ?? ''} ${r.image_sizes ?? ''}`).join(' ').toLowerCase()
    return new Set(bases.filter(b => text.includes(b)))
  },

  /** Recipes whose image or image_sizes reference the given upload UUID (with canEdit for the caller). */
  async findByImageBase(imageBase: string, userId?: string, householdId?: string): Promise<Recipe[]> {
    const db = PostgreSQLDatabase.getInstance()
    const params: any[] = []
    let sql = 'SELECT recipes.*'
    if (householdId) {
      sql += `, ${memberOfHouseholdSql('$1')} as is_household_member`
      params.push(householdId)
    }
    sql += ` FROM recipes WHERE recipes.image LIKE $${params.length + 1} OR recipes.image_sizes LIKE $${params.length + 1}`
    params.push(`%${imageBase}%`)
    const rows = await db.all<RecipeRow>(sql, params)
    return rows.map(row => rowToRecipe(row, userId, householdId))
  },

  async checkPublicNameExists(name: string, excludeId?: string): Promise<boolean> {
    const db = PostgreSQLDatabase.getInstance()
    let sql = 'SELECT COUNT(*) as count FROM recipes WHERE name = $1 AND visibility = \'public\''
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
      console.warn(`${invalidIngredients.length} ingredient(s) could not be parsed`) // no recipe text in the logs
    }

    // Normalize tags before storing
    const normalizedTags = data.tags ? TagHelper.normalizeTags(data.tags) : []

    // Auto-infer values if not provided
    const prepTimeMinutes = data.prepTimeMinutes || this.inferPrepTime(data.instructions, flatIngredients)
    const servings = data.servings || this.inferServings(flatIngredients)

    let visibility: Visibility = data.visibility ?? 'friends'

    // A public recipe whose name is already taken publicly falls back to friends, so it still reaches friends
    if (visibility === 'public' && await this.checkPublicNameExists(data.name)) {
      visibility = 'friends'
    }

    // Public recipes carry no household; everything else records the creator's household
    const householdId = visibility !== 'public' && data.userId ? data.householdId || null : null

    const normalizedLanguage = data.language ? data.language.trim().toLowerCase() : null

    const sql = `
      INSERT INTO recipes (
        id, name, description, prep_time_minutes, cook_time_minutes, total_time_minutes, servings,
        ingredients, instructions, image, image_sizes, blur_data_url, source_url, visibility, user_id, household_id, copied_from, tags,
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
      visibility,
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
    // Built for the creator, so the response has canEdit, the share token and the raw import fields
    return this.findById(id, data.userId) as Promise<Recipe>
  },

  /** viewer: whose canEdit/shareToken the returned recipe is built for (the editor who made the change). */
  async update(id: string, data: UpdateRecipeRequest, viewer?: { userId?: string; householdId?: string }): Promise<Recipe> {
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
    if (data.visibility !== undefined) {
      updates.push(`visibility = $${params.length + 1}`)
      params.push(data.visibility)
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

    return this.findById(id, viewer?.userId, viewer?.householdId) as Promise<Recipe>
  },

  async delete(id: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    // Comments cascade with the recipe; their photo files must go too
    const photoIds = await commentModel.imageIdsForRecipe(id)
    await db.run('DELETE FROM recipes WHERE id = $1', [id])
    await commentPhotoService.remove(photoIds)
  },

  async updateAiEnhancedNotes(id: string, enhancedNotes: string, viewer?: { userId?: string; householdId?: string }): Promise<Recipe> {
    const db = PostgreSQLDatabase.getInstance()
    const now = new Date().toISOString()

    await db.run(
      'UPDATE recipes SET ai_enhanced_notes = $1, ai_notes_stale = false, updated_at = $2 WHERE id = $3',
      [enhancedNotes, now, id]
    )

    return this.findById(id, viewer?.userId, viewer?.householdId) as Promise<Recipe>
  },

  /**
   * Distinct tags of the recipes the viewer could list with these filters (same scope rules as findPage),
   * so tags of recipes the viewer cannot see never leak.
   */
  async getAllTags(filters: RecipeFilters = {}): Promise<string[]> {
    const db = PostgreSQLDatabase.getInstance()
    const { where, params } = this._buildWhere(filters)
    // $1 (householdId) may be unreferenced for some scopes; pin its type so Postgres accepts it.
    const pinned = filters.householdId ? `${where} AND $1::text IS NOT NULL` : where
    const rows = await db.all<{ tags: string }>(
      `SELECT DISTINCT recipes.tags FROM recipes${pinned} AND recipes.tags IS NOT NULL AND recipes.tags != '[]'`,
      params
    )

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

  async copyRecipe(sourceId: string, user: { id: string; householdId?: string }, name?: string): Promise<Recipe> {
    // Built for the copier, so the raw import fields (editors only) are copied only within a household
    const sourceRecipe = await this.findById(sourceId, user.id, user.householdId)
    if (!sourceRecipe) {
      throw createError('Recipe not found', 404)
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
      visibility: 'household', // Copies are always private initially
      userId: user.id,
      householdId: user.householdId,
      copiedFrom: sourceId
    }

    const created = await this.create(copyData)
    if (sourceRecipe.aiEnhancedNotes) {
      return this.updateAiEnhancedNotes(created.id, sourceRecipe.aiEnhancedNotes, { userId: user.id, householdId: user.householdId })
    }
    return created
  },

  /** The oldest copy of `sourceId` made by this user or a current member of their household, if any. */
  async findSavedCopyId(sourceId: string, user: { id: string; householdId?: string }): Promise<string | undefined> {
    const row = await PostgreSQLDatabase.getInstance().get<{ id: string }>(SAVED_COPY_SQL, savedCopyParams(sourceId, user))
    return row?.id
  },

  /** @username and display-name data of the user who created the recipe, or undefined if that user no longer exists. */
  async findAuthor(recipeId: string): Promise<{ username: string; displayName: string; householdId: string | null } | undefined> {
    const row = await PostgreSQLDatabase.getInstance().get<{ username: string | null; display_name: string; household_id: string | null }>(
      `SELECT u.username, u.display_name, u.household_id FROM recipes r JOIN users u ON u.id = r.user_id WHERE r.id = $1`,
      [recipeId]
    )
    return row?.username ? { username: row.username, displayName: row.display_name, householdId: row.household_id } : undefined
  },

  /**
   * "Save to my recipes": the caller's household gets at most one private copy of someone else's recipe.
   * Saving again, or by a housemate, returns the existing copy. Saves for the same (household, recipe) run one
   * after another in this process, so no duplicate is made. No DB connection is held while waiting, so many
   * simultaneous saves cannot starve the pool.
   */
  async saveRecipe(sourceId: string, user: { id: string; householdId?: string }): Promise<{ recipe: Recipe; alreadySaved: boolean }> {
    const key = `${user.householdId ?? user.id}:${sourceId}`
    const run = (saveQueues.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const existingId = await this.findSavedCopyId(sourceId, user)
      // The copy may be deleted between the lookup and this read: then there is no copy, so make one
      const existing = existingId ? await this.findById(existingId, user.id, user.householdId) : null
      if (existing) return { recipe: existing, alreadySaved: true }
      return { recipe: await this.copyRecipe(sourceId, user), alreadySaved: false }
    })
    saveQueues.set(key, run)
    try {
      return await run
    } finally {
      if (saveQueues.get(key) === run) saveQueues.delete(key)
    }
  }
}
