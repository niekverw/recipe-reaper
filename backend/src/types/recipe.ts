export interface IngredientCategory {
  category?: string
  items: string[]
}

/** Who can see a recipe: 'household' is shown as "Private" in the UI. */
export type Visibility = 'household' | 'friends' | 'public'
export const VISIBILITIES: readonly Visibility[] = ['household', 'friends', 'public']
export const isVisibility = (v: unknown): v is Visibility => typeof v === 'string' && (VISIBILITIES as readonly string[]).includes(v)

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
    small: { url: string; width: number; height: number; webp?: string }
    medium: { url: string; width: number; height: number; webp?: string }
    large: { url: string; width: number; height: number; webp?: string }
  }
  blurDataUrl?: string
  sourceUrl?: string
  visibility: Visibility
  aiEnhancedNotes?: string | null
  aiNotesStale?: boolean // true when the recipe was re-imported after the notes were generated
  tags?: string[]
  userId?: string
  householdId?: string
  // Original input tracking (stores pre-AI processing data)
  originalScrapedData?: string // JSON string of raw scraper output (URL imports)
  originalTextInput?: string // Original recipe text (text imports)
  importAdditionalContext?: string // Additional context from "+" button
  language?: string // ISO 639-1 language code (2 letters) detected by AI
  copiedFrom?: string // id of the recipe this was copied from (null once the original is deleted)
  copiedFromName?: string // name of the original, when it still exists (detail view only)
  copiedFromUsername?: string // @username of the original's owner, only when it is someone else's recipe (detail view)
  savedRecipeId?: string // detail view of someone else's recipe: the caller's household's saved copy, if any
  canComment?: boolean // detail view: only present (true) for viewers who may see and write comments
  commentCount?: number // detail view: only with canComment
  authorDisplayName?: string // detail view, only for the author's household and its friends
  authorUsername?: string // detail view (everyone who can open it except the owner) and feed items
  authorHouseholdName?: string // feed items only
  // Feed items only (with authorUsername, authorHouseholdName and commentCount)
  lastActivityAt?: string
  lastActivityType?: 'recipe' | 'comment' | 'comment_photo'
  lastActivityUsername?: string
  latestComments?: { id: string; username: string; displayName?: string; body: string; imageUrl?: string; createdAt: string }[]
  /** Set when the newest activity is a photo comment (the feed shows a photo post) */
  latestPhoto?: { commentId: string; username: string; displayName?: string; body: string; imageUrl: string; createdAt: string }
  shareToken?: string // secret for share links of non-public recipes; only sent to editors
  createdAt: string
  updatedAt: string
  // Permissions computed based on current user context
  canEdit?: boolean
}

export interface CreateRecipeRequest {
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
    small: { url: string; width: number; height: number; webp?: string }
    medium: { url: string; width: number; height: number; webp?: string }
    large: { url: string; width: number; height: number; webp?: string }
  }
  blurDataUrl?: string
  sourceUrl?: string
  visibility?: Visibility // defaults to 'friends'
  tags?: string[]
  // User context (set by controller)
  userId?: string
  householdId?: string
  copiedFrom?: string
  // Original input tracking (stores pre-AI processing data)
  originalScrapedData?: string
  originalTextInput?: string
  importAdditionalContext?: string
  language?: string
}

export interface UpdateRecipeRequest {
  name?: string
  description?: string
  prepTimeMinutes?: number
  cookTimeMinutes?: number
  totalTimeMinutes?: number
  servings?: number
  ingredients?: string[] | IngredientCategory[]
  instructions?: string[]
  image?: string
  imageSizes?: {
    small: { url: string; width: number; height: number; webp?: string }
    medium: { url: string; width: number; height: number; webp?: string }
    large: { url: string; width: number; height: number; webp?: string }
  }
  blurDataUrl?: string
  sourceUrl?: string
  visibility?: Visibility
  tags?: string[]
  language?: string
  // Provenance (only written when present, e.g. on re-import from source)
  originalScrapedData?: string
  originalTextInput?: string
  importAdditionalContext?: string
}

export interface RecipeFilters {
  search?: string
  sortBy?: 'name' | 'time' | 'servings' | 'recent'
  visibility?: Visibility
  tags?: string[]
  limit?: number
  offset?: number
  mine?: boolean // only recipes where user_id = current user
  // User context for access control
  userId?: string
  householdId?: string
  // Only the shareable recipes (visibility 'friends' or 'public') of this (friend) household; replaces scope
  friendHouseholdId?: string
  // Recipe context
  scope?: 'my' | 'friends' | 'public' | 'feed' | 'all'  // 'my' = user's accessible recipes, 'friends' = friends' shared recipes, 'public' = public from others, 'all' = everything user can see
}