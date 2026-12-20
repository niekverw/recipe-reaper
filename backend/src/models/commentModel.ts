import { randomUUID } from 'crypto'
import { PostgreSQLDatabase } from './database-pg'

export const COMMENT_MAX_LENGTH = 1000

/** Authenticated route that serves a comment's photo */
export const commentImageUrl = (commentId: string) => `/api/comments/${commentId}/image`

/** A comment with its author's @username and display name (no email or other private fields). `userId` is for server-side checks only. */
export interface Comment {
  id: string
  recipeId: string
  userId: string
  username: string
  displayName: string
  /** The commenter's current household, for the controller's display-name rule */
  householdId: string | null
  body: string
  /** File id of the photo, if any (served by GET /api/comments/:id/image) */
  imageId: string | null
  createdAt: string
}

interface CommentRow {
  id: string
  recipe_id: string
  user_id: string
  username: string
  display_name: string
  household_id: string | null
  body: string
  image_id: string | null
  created_at: Date | string
}

const db = () => PostgreSQLDatabase.getInstance()

const SELECT = `SELECT c.id, c.recipe_id, c.user_id, u.username, u.display_name, u.household_id, c.body, c.image_id, c.created_at
  FROM recipe_comments c JOIN users u ON u.id = c.user_id`

const toComment = (row: CommentRow): Comment => ({
  id: row.id,
  recipeId: row.recipe_id,
  userId: row.user_id,
  username: row.username,
  displayName: row.display_name,
  householdId: row.household_id,
  body: row.body,
  imageId: row.image_id,
  createdAt: new Date(row.created_at).toISOString()
})

export const commentModel = {
  /** All comments of a recipe, oldest first. */
  async listForRecipe(recipeId: string): Promise<Comment[]> {
    const rows = await db().all<CommentRow>(`${SELECT} WHERE c.recipe_id = $1 ORDER BY c.created_at, c.id`, [recipeId])
    return rows.map(toComment)
  },

  /** `body` must already be trimmed and validated; it may be empty only with an `imageId`. */
  async create(recipeId: string, userId: string, body: string, imageId: string | null = null): Promise<Comment> {
    const id = randomUUID()
    await db().run('INSERT INTO recipe_comments (id, recipe_id, user_id, body, image_id) VALUES ($1, $2, $3, $4, $5)', [id, recipeId, userId, body, imageId])
    const row = await db().get<CommentRow>(`${SELECT} WHERE c.id = $1`, [id])
    return toComment(row!)
  },

  async findById(id: string): Promise<Comment | null> {
    const row = await db().get<CommentRow>(`${SELECT} WHERE c.id = $1`, [id])
    return row ? toComment(row) : null
  },

  async delete(id: string): Promise<void> {
    await db().run('DELETE FROM recipe_comments WHERE id = $1', [id])
  },

  /** Photo ids of a recipe's comments (to remove the files before the recipe goes). */
  async imageIdsForRecipe(recipeId: string): Promise<string[]> {
    const rows = await db().all<{ image_id: string }>('SELECT image_id FROM recipe_comments WHERE recipe_id = $1 AND image_id IS NOT NULL', [recipeId])
    return rows.map(r => r.image_id)
  },

  async count(recipeId: string): Promise<number> {
    const row = await db().get<{ n: string }>('SELECT COUNT(*) AS n FROM recipe_comments WHERE recipe_id = $1', [recipeId])
    return Number(row?.n ?? 0)
  },

  /** For the feed: comment counts of many recipes at once (recipes without comments are absent). */
  async countsFor(recipeIds: string[]): Promise<Map<string, number>> {
    if (recipeIds.length === 0) return new Map()
    const rows = await db().all<{ recipe_id: string; n: string }>(
      'SELECT recipe_id, COUNT(*) AS n FROM recipe_comments WHERE recipe_id = ANY($1) GROUP BY recipe_id',
      [recipeIds]
    )
    return new Map(rows.map(r => [r.recipe_id, Number(r.n)]))
  },

  /** For the feed: the latest `limit` comments per recipe, each list oldest first. */
  async latestFor(recipeIds: string[], limit = 2): Promise<Map<string, Comment[]>> {
    const map = new Map<string, Comment[]>()
    if (recipeIds.length === 0) return map
    const rows = await db().all<CommentRow>(
      `SELECT * FROM (
         SELECT c.id, c.recipe_id, c.user_id, u.username, u.display_name, u.household_id, c.body, c.image_id, c.created_at,
                row_number() OVER (PARTITION BY c.recipe_id ORDER BY c.created_at DESC, c.id DESC) AS rn
         FROM recipe_comments c JOIN users u ON u.id = c.user_id
         WHERE c.recipe_id = ANY($1)
       ) latest WHERE rn <= $2 ORDER BY created_at, id`,
      [recipeIds, limit]
    )
    for (const row of rows) {
      map.set(row.recipe_id, [...(map.get(row.recipe_id) ?? []), toComment(row)])
    }
    return map
  }
}
