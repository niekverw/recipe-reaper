import { Household, User } from '../types/user'
import { ApiError, NetworkError } from '../offline/errors'
import { GET_TIMEOUT_MS, OUTBOX_TIMEOUT_MS, withTimeout } from '../offline/timeout'
import { emitRecipeChange } from '../offline/recipeEvents'

const translateScraperErrorMessage = (message: string | undefined | null): string | undefined => {
  if (!message) return message ?? undefined

  const normalized = message.toLowerCase()

  const scraperHints = [
    "nonetype",
    'recipe scrape failed',
    'unable to parse recipe',
    'not currently supported',
  ]

  const hasScraperSignature = scraperHints.some((hint) => normalized.includes(hint))

  if (hasScraperSignature) {
    return 'This website is not currently supported by the recipe scraper. Try using the "Text" or "Image" import options instead.'
  }

  return message
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

export interface IngredientCategory {
  category?: string
  items: string[]
}

/** Who can see a recipe. 'household' is shown as "Private" in the UI. */
export type Visibility = 'household' | 'friends' | 'public'

export interface Recipe {
  id: string
  name: string
  description: string
  prepTimeMinutes: number
  cookTimeMinutes?: number
  totalTimeMinutes?: number
  servings: number
  ingredients: string[] | IngredientCategory[]
  instructions: string[]
  image?: string
  imageSizes?: {
    small: { url: string; width: number; height?: number; webp?: string }
    medium: { url: string; width: number; height?: number; webp?: string }
    large: { url: string; width: number; height?: number; webp?: string }
  }
  blurDataUrl?: string
  sourceUrl?: string
  aiEnhancedNotes?: string
  aiNotesStale?: boolean
  tags?: string[]
  visibility: Visibility
  userId?: string
  householdId?: string
  language?: string
  copiedFrom?: string
  copiedFromName?: string
  /** Detail view of a copy of someone else's recipe: @username of the original's owner */
  copiedFromUsername?: string
  /** Someone else's recipe: this household's saved copy, if any */
  savedRecipeId?: string
  /** Detail view, only for people who may comment: whether to offer comments, and how many there are */
  canComment?: boolean
  commentCount?: number
  /** Detail view: "by @username (Name)" */
  authorUsername?: string
  /** Only for the author's household and its friends */
  authorDisplayName?: string
  authorHouseholdName?: string
  /** Feed items: why the recipe is in the feed, and its latest two comments (oldest first); commentCount is the total */
  lastActivityAt?: string
  lastActivityType?: 'recipe' | 'comment' | 'comment_photo'
  lastActivityUsername?: string
  latestComments?: FeedComment[]
  /** Set when the newest activity is a photo comment: the feed item is shown as a photo post */
  latestPhoto?: FeedPhoto
  /** Secret for "anyone with the link" share URLs of Private recipes; only sent to editors */
  shareToken?: string
  createdAt: string
  updatedAt: string
  canEdit?: boolean
}

export interface FeedComment {
  id: string
  username: string
  displayName?: string
  body: string
  /** Photo of the comment (an authenticated API path) */
  imageUrl?: string
  createdAt: string
}

export interface FeedPhoto {
  commentId: string
  username: string
  displayName?: string
  body: string
  imageUrl: string
  createdAt: string
}

export interface RecipeComment {
  id: string
  username: string
  /** Only sent for people in your household or friends of it */
  displayName?: string
  body: string
  /** Photo of the comment (an authenticated API path); body may then be empty */
  imageUrl?: string
  createdAt: string
  /** The viewer wrote it, or belongs to the recipe's household */
  canDelete: boolean
}

export interface CreateRecipeData {
  name: string
  description: string
  prepTimeMinutes?: number
  cookTimeMinutes?: number
  totalTimeMinutes?: number
  servings?: number
  ingredients: string[] | IngredientCategory[]
  instructions: string[]
  image?: string
  imageSizes?: {
    small: { url: string; width: number; height?: number; webp?: string }
    medium: { url: string; width: number; height?: number; webp?: string }
    large: { url: string; width: number; height?: number; webp?: string }
  }
  blurDataUrl?: string
  sourceUrl?: string
  tags?: string[]
  visibility?: Visibility
  householdId?: string
  // Original input tracking
  originalScrapedData?: string
  originalTextInput?: string
  importAdditionalContext?: string
  language?: string
}

export interface UpdateRecipeData extends Partial<CreateRecipeData> {}

export type RecipeSortBy = 'name' | 'time' | 'servings' | 'recent'

/** Recipes page tabs: my = own household, friends = friends' shared recipes, public = public recipes of others; all = both own and public */
export type RecipeScope = 'my' | 'friends' | 'public' | 'feed' | 'all'

export interface RecipeFilters {
  search?: string
  sortBy?: RecipeSortBy
  tags?: string[]
  limit?: number
  offset?: number
  scope?: RecipeScope
}

export interface IngredientParsingOptions {
  language?: string
  additionalUOMs?: Record<string, string>
  allowLeadingOf?: boolean
}

export interface ParsedIngredient {
  quantity: number | null
  unit: string | null
  ingredient: string
  preparation: string | null
  original: string
}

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

export interface AddToShoppingListRequest {
  ingredients: string[]
  recipeId?: string
  recipeName?: string
  scale?: number
  /** Client-generated uuid; the server uses it as the row id when a single new row is created. */
  clientId?: string
}

export interface ShoppingListRequestOptions {
  /** Sent as Idempotency-Key so a replayed request is a no-op server-side. */
  idempotencyKey?: string
}

/** Only keyed (outbox) writes are safe to abort and repeat. */
const outboxTimeout = (opts?: ShoppingListRequestOptions) => (opts?.idempotencyKey ? OUTBOX_TIMEOUT_MS : undefined)

const idempotencyHeaders = (opts?: ShoppingListRequestOptions): Record<string, string> =>
  opts?.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}

class ApiService {
  /** GETs time out by default; writes only when the caller says they are safe to repeat. */
  private request<T>(endpoint: string, options?: RequestInit, timeoutMs?: number): Promise<T> {
    const isGet = (options?.method || 'GET') === 'GET'
    return withTimeout(timeoutMs ?? (isGet ? GET_TIMEOUT_MS : undefined), options?.signal,
      signal => this.send<T>(endpoint, signal ? { ...options, signal } : options))
  }

  private async send<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const url = `${API_BASE_URL}${endpoint}`
    const startTime = performance.now()

    // Don't set Content-Type for FormData, let the browser set it
    const isFormData = options?.body instanceof FormData
    const headers = isFormData
      ? { ...options?.headers }
      : {
          'Content-Type': 'application/json',
          ...options?.headers,
        }

    let response: Response
    try {
      response = await fetch(url, {
        credentials: 'include',
        ...options,
        headers, // after ...options so caller-supplied headers merge with Content-Type instead of replacing it
      })
    } catch (err) {
      // fetch() only rejects (with a TypeError) when the request never got a response
      if (err instanceof TypeError) throw new NetworkError(undefined, { cause: err })
      throw err
    }

    // Track API call for performance monitoring
    const duration = performance.now() - startTime
    try {
      // Dynamically import to avoid circular dependencies
      import('../utils/performanceMonitor').then(({ performanceMonitor }) => {
        performanceMonitor.trackAPICall(
          endpoint,
          options?.method || 'GET',
          response.status,
          Math.round(duration)
        )
      }).catch(() => {
        // Silently fail if performance monitor isn't available
      })
    } catch (e) {
      // Silently fail
    }

    if (!response.ok) {
      // Try to parse error response as JSON
      const fallbackErrorMessage = `Server error (${response.status})`
      let errorMessage = fallbackErrorMessage
      let errorCode: string | undefined

      try {
        const errorData = await response.json()
        errorMessage = errorData.error?.message || errorData.message || errorMessage
        if (typeof errorData.error?.code === 'string') errorCode = errorData.error.code
      } catch (parseError) {
        // If JSON parsing fails, try to get text response
        try {
          const errorText = await response.text()
          // gateway pages (Cloudflare 502 etc.) are HTML: never show markup as an error message
          if (errorText && !/html/i.test(response.headers.get('content-type') ?? '') && !/^\s*</.test(errorText)) {
            errorMessage = errorText
          }
        } catch (textError) {
          // Use default error message with status code
        }
      }

      // Provide helpful messages for common HTTP status codes
      const friendlyErrorMessage = translateScraperErrorMessage(errorMessage)
      if (friendlyErrorMessage) {
        errorMessage = friendlyErrorMessage
      }

      if (response.status === 429) {
        errorMessage = 'Rate limit exceeded. Please wait a moment and try again.'
      } else if (response.status === 503 || response.status === 502 || response.status === 504) {
        errorMessage = 'Service temporarily unavailable. Please try again in a few moments.'
      } else if (response.status === 500) {
        const hasMeaningfulMessage = errorMessage &&
          errorMessage !== fallbackErrorMessage &&
          !/internal server error/i.test(errorMessage)

        if (!hasMeaningfulMessage) {
          errorMessage = 'An internal server error occurred. Please try again.'
        }
      }

      throw new ApiError(errorMessage, response.status, errorCode)
    }

    // Handle responses with no content (like DELETE operations)
    if (response.status === 204 || response.headers.get('content-length') === '0') {
      return {} as T
    }

    try {
      return await response.json()
    } catch (e) {
      // 2xx with a non-JSON body (proxy/captive-portal page): the API did not really answer
      if (e instanceof SyntaxError) throw new NetworkError('Unexpected non-JSON response', { cause: e })
      throw e
    }
  }

  // Recipe CRUD operations
  async getAuthStatus(): Promise<{ authenticated?: boolean; user?: { id: string } }> {
    return this.request('/auth/status')
  }

  async getRecipesPage(
    filters: RecipeFilters & { fields?: 'summary'; mine?: boolean } = {}
  ): Promise<{ recipes: Recipe[]; total: number }> {
    const params = new URLSearchParams()

    if (filters.search) params.append('search', filters.search)
    if (filters.sortBy) params.append('sortBy', filters.sortBy)
    if (filters.tags && filters.tags.length > 0) filters.tags.forEach(t => params.append('tags', t))
    if (filters.limit) params.append('limit', filters.limit.toString())
    if (filters.offset) params.append('offset', filters.offset.toString())
    if (filters.scope) params.append('scope', filters.scope)
    if (filters.mine) params.append('mine', 'true')
    if (filters.fields) params.append('fields', filters.fields)

    const queryString = params.toString()
    const endpoint = queryString ? `/recipes?${queryString}` : '/recipes'

    const response = await this.request<{ recipes: Recipe[]; total?: number }>(endpoint)
    return { recipes: response.recipes, total: response.total ?? response.recipes.length }
  }

  async getRecipes(filters?: RecipeFilters): Promise<Recipe[]> {
    return (await this.getRecipesPage(filters)).recipes
  }

  async getRecipe(id: string, shareToken?: string, friendCode?: string): Promise<Recipe> {
    const params = new URLSearchParams()
    if (shareToken) params.set('s', shareToken)
    if (friendCode) params.set('f', friendCode)
    const queryString = params.toString()
    const query = queryString ? `?${queryString}` : ''
    const response = await this.request<{recipe: Recipe}>(`/recipes/${id}${query}`)
    return response.recipe
  }

  async createRecipe(data: CreateRecipeData): Promise<Recipe> {
    if (!navigator.onLine) {
      throw new Error('You are offline. Please reconnect to create recipes.')
    }

    const response = await this.request<{recipe: Recipe}>('/recipes', {
      method: 'POST',
      body: JSON.stringify(data),
    })

    emitRecipeChange()
    return response.recipe
  }

  async updateRecipe(id: string, data: UpdateRecipeData): Promise<Recipe> {
    if (!navigator.onLine) {
      throw new Error('You are offline. Please reconnect to update recipes.')
    }

    const response = await this.request<{recipe: Recipe}>(`/recipes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })

    emitRecipeChange()
    return response.recipe
  }

  async deleteRecipe(id: string): Promise<void> {
    if (!navigator.onLine) {
      throw new Error('You are offline. Please reconnect to delete recipes.')
    }

    await this.request<void>(`/recipes/${id}`, {
      method: 'DELETE',
    })
    emitRecipeChange({ deletedId: id })
  }

  async getComments(recipeId: string): Promise<RecipeComment[]> {
    const response = await this.request<{ comments: RecipeComment[] }>(`/recipes/${recipeId}/comments`)
    return response.comments
  }

  async addComment(recipeId: string, body: string, photo?: File): Promise<RecipeComment> {
    let payload: BodyInit
    if (photo) {
      payload = new FormData()
      payload.append('body', body)
      payload.append('photo', photo)
    } else {
      payload = JSON.stringify({ body })
    }
    const response = await this.request<{ comment: RecipeComment }>(`/recipes/${recipeId}/comments`, {
      method: 'POST',
      body: payload,
    })
    return response.comment
  }

  async deleteComment(commentId: string): Promise<void> {
    await this.request<void>(`/comments/${commentId}`, { method: 'DELETE' })
  }


  // Recipe scraping operation
  async scrapeRecipeFromUrl(url: string, targetLanguage?: string, additionalContext?: string, includePageText?: boolean, signal?: AbortSignal) {
    const payload: Record<string, unknown> = { url }

    if (targetLanguage) {
      payload.targetLanguage = targetLanguage
    }

    if (additionalContext) {
      payload.additionalContext = additionalContext
    }

    // Backend defaults to including page text; only send when opting out
    if (includePageText === false) {
      payload.includePageText = false
    }

    return this.request<{
      recipeData: {
        name: string
        description: string
        ingredients: string[]
        instructions: string[]
        image?: string
        sourceUrl: string
        prepTimeMinutes?: number
        cookTimeMinutes?: number
        totalTimeMinutes?: number
        servings?: number
        originalScrapedData?: string
        importAdditionalContext?: string
        language?: string
      }
    }>('/recipes/scrape', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    })
  }

  // Recipe text parsing operation using Google Gemini
  async parseRecipeFromTextGemini(text: string, targetLanguage?: string, additionalContext?: string, signal?: AbortSignal) {
    const payload: Record<string, unknown> = { text }

    if (targetLanguage) {
      payload.targetLanguage = targetLanguage
    }

    if (additionalContext) {
      payload.additionalContext = additionalContext
    }

    return this.request<{
      recipeData: {
        name: string
        description: string
        ingredients: string[]
        instructions: string[]
        image?: string
        sourceUrl?: string
        prepTimeMinutes?: number
        cookTimeMinutes?: number
        totalTimeMinutes?: number
        servings?: number
        originalTextInput?: string
        importAdditionalContext?: string
        language?: string
      }
    }>('/recipes/parse-text-gemini', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    })
  }

  // Recipe image parsing operation using Vision API + Gemini
  async parseRecipeFromImage(imageFile: File, targetLanguage?: string, signal?: AbortSignal) {
    const formData = new FormData()
    formData.append('image', imageFile)
    if (targetLanguage) {
      formData.append('targetLanguage', targetLanguage)
    }

    return this.request<{
      recipeData: {
        name: string
        description: string
        ingredients: string[]
        instructions: string[]
        image?: string
        sourceUrl?: string
        prepTimeMinutes?: number
        cookTimeMinutes?: number
        totalTimeMinutes?: number
        servings?: number
        language?: string
      }
      extractedText: string
    }>('/recipes/parse-image', {
      method: 'POST',
      body: formData,
      signal,
    })
  }

  // Recipe enhancement operation using AI
  async enhanceRecipe(id: string, force = false) {
    const response = await this.request<{
      message: string
      recipe: Recipe
    }>(`/recipes/${id}/enhance${force ? '?force=true' : ''}`, {
      method: 'POST',
    })

    emitRecipeChange()
    return response
  }

  // Upload image and get URL (no recipe parsing)
  async uploadImage(imageFile: File) {
    const formData = new FormData()
    formData.append('image', imageFile)

    return this.request<{
      imageUrl: string
      imageSizes: {
        small: { url: string; width: number; height?: number }
        medium: { url: string; width: number; height?: number }
        large: { url: string; width: number; height?: number }
      }
    }>('/recipes/upload-image', {
      method: 'POST',
      body: formData,
    })
  }

  // Delete uploaded image by filename
  async deleteImage(filename: string) {
    return this.request<void>(`/recipes/delete-image/${filename}`, {
      method: 'DELETE',
    })
  }

  // Helper to determine the public frontend URL for image URLs
  private getPublicBackendUrl(): string {
    const currentUrl = window.location
    const hostname = currentUrl.hostname
    const port = currentUrl.port || (currentUrl.protocol === 'https:' ? '443' : '80')

    // Return the frontend URL (images will be served via proxy)
    return `${currentUrl.protocol}//${hostname}:${port}`
  }

  // Helper to construct full URL from relative path or return external URLs as-is
  public constructImageUrl(imagePath: string): string {
    if (!imagePath) return ''

    // If it's already a full URL (external image), return as-is
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
      return imagePath
    }

    // If it's a relative path starting with /uploads, construct full URL
    if (imagePath.startsWith('/uploads/')) {
      return `${this.getPublicBackendUrl()}${imagePath}`
    }

    // For any other relative paths, also construct full URL
    if (imagePath.startsWith('/')) {
      return `${this.getPublicBackendUrl()}${imagePath}`
    }

    // Fallback - return as-is
    return imagePath
  }

  // Unique tags of the recipes the viewer can see in the given scope (default: their own recipes)
  async getAllTags(scope?: RecipeScope): Promise<string[]> {
    const response = await this.request<{ tags: string[] }>(`/recipes/tags${scope ? `?scope=${scope}` : ''}`)
    return response.tags
  }

  // Duplicate your own recipe, or save someone else's as a private copy (an existing copy is returned, alreadySaved)
  async copyRecipe(id: string, data: { shareToken?: string } = {}): Promise<{ recipe: Recipe; alreadySaved: boolean }> {
    const response = await this.request<{ recipe: Recipe; alreadySaved: boolean }>(`/recipes/${id}/copy`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
    emitRecipeChange()
    return response
  }

  // Check if recipe name exists in public recipes
  async checkRecipeName(name: string, excludeId?: string): Promise<{ exists: boolean; message: string }> {
    const params = new URLSearchParams()
    params.append('name', name)
    if (excludeId) params.append('excludeId', excludeId)

    return this.request<{ exists: boolean; message: string }>(`/recipes/check-name?${params.toString()}`)
  }

  // Household management functions
  async getCurrentHousehold(): Promise<{ household: Household | null }> {
    return this.request<{ household: Household | null }>('/households/current')
  }

  async regenerateInviteCode(): Promise<{ household: Household }> {
    return this.request<{ household: Household }>('/households/regenerate-invite', {
      method: 'POST'
    })
  }

  // Shopping list methods
  async getShoppingList(): Promise<ShoppingListItem[]> {
    return this.request<ShoppingListItem[]>('/shopping-list')
  }

  async addToShoppingList(data: AddToShoppingListRequest, opts?: ShoppingListRequestOptions): Promise<{ message: string; items: ShoppingListItem[]; idMap?: Record<string, string> }> {
    const result = await this.request<{ message: string; items: ShoppingListItem[]; idMap?: Record<string, string> }>('/shopping-list', {
      method: 'POST',
      headers: idempotencyHeaders(opts),
      body: JSON.stringify(data)
    }, outboxTimeout(opts))
    return result
  }

  async updateShoppingListItem(id: string, data: { isCompleted: boolean }, opts?: ShoppingListRequestOptions): Promise<ShoppingListItem> {
    const result = await this.request<ShoppingListItem>(`/shopping-list/${id}`, {
      method: 'PUT',
      headers: idempotencyHeaders(opts),
      body: JSON.stringify(data)
    }, outboxTimeout(opts))
    return result
  }

  async deleteShoppingListItem(id: string, opts?: ShoppingListRequestOptions): Promise<{ message: string }> {
    const result = await this.request<{ message: string }>(`/shopping-list/${id}`, {
      method: 'DELETE',
      headers: idempotencyHeaders(opts)
    }, outboxTimeout(opts))
    return result
  }

  async clearCompletedShoppingItems(): Promise<{ message: string }> {
    const result = await this.request<{ message: string }>('/shopping-list/completed', {
      method: 'DELETE'
    })
    return result
  }

  async clearAllShoppingItems(): Promise<{ message: string }> {
    const result = await this.request<{ message: string }>('/shopping-list', {
      method: 'DELETE'
    })
    return result
  }

  // Update user's default translation language preference
  async updateTranslationPreference(language: string | null): Promise<{ message: string; user: User }> {
    return this.request<{ message: string; user: User }>('/auth/translation-preference', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    })
  }
}

export const apiService = new ApiService()
