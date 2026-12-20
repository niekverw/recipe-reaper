import { PostgreSQLDatabase } from './database-pg'
import { householdModel } from './householdModel'
import { userModel } from './userModel'

/** What the account's deletion left on disk: the caller removes these files once the transaction has committed. */
export interface DeletedAccountFiles {
  /** `image` / `image_sizes` text of the deleted recipes (the upload file names are inside) */
  recipeImageTexts: string[]
  /** Photo ids of comments that went with the account (own comments and comments on its recipes) */
  commentImageIds: string[]
}

/**
 * Everything the user's account owns. Rows are deleted explicitly, in dependency order, in one transaction
 * (no schema change: users.id is referenced with NO ACTION by recipes / shopping_lists, so those go first).
 * Rows that other people's data points at survive with the link cleared: saved copies (copied_from SET NULL),
 * shopping items of other users (recipe_id SET NULL), friendship requests (requested_by_user SET NULL).
 */
export const accountModel = {
  async deleteAccount(userId: string): Promise<DeletedAccountFiles> {
    return PostgreSQLDatabase.getInstance().transaction(async (client) => {
      const q = async <T>(sql: string, params: any[] = []) => (await client.query(sql, params)).rows as T[]

      const user = (await q<{ household_id: string | null }>('SELECT household_id FROM users WHERE id = $1 FOR UPDATE', [userId]))[0]
      if (!user) return { recipeImageTexts: [], commentImageIds: [] }

      // Locked first, so nobody can add a comment between the two deletes below (its photo file would be orphaned)
      await client.query('SELECT id FROM recipes WHERE user_id = $1 FOR UPDATE', [userId])
      // Own comments plus other people's comments on the recipes that are about to go:
      const photos = await q<{ image_id: string | null }>(
        `DELETE FROM recipe_comments WHERE user_id = $1 OR recipe_id IN (SELECT id FROM recipes WHERE user_id = $1) RETURNING image_id`, [userId])
      const recipes = await q<{ image: string | null; image_sizes: string | null }>(
        'DELETE FROM recipes WHERE user_id = $1 RETURNING image, image_sizes', [userId])
      await client.query('DELETE FROM shopping_lists WHERE user_id = $1', [userId])
      await client.query('DELETE FROM shopping_list_ops WHERE user_id = $1', [userId])
      await client.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId])
      await userModel.deleteSessions(userId, { client })

      if (user.household_id) {
        const emptied = await householdModel.removeMemberIn(client, userId, user.household_id)
        if (emptied) await householdModel.deleteEmptyIn(client, user.household_id)
      }
      await client.query('DELETE FROM users WHERE id = $1', [userId])

      return {
        recipeImageTexts: recipes.flatMap(r => [r.image, r.image_sizes]).filter((t): t is string => Boolean(t)),
        commentImageIds: photos.map(p => p.image_id).filter((id): id is string => Boolean(id))
      }
    })
  },

  /** Raw rows of everything stored about the user (the service shapes them for export). */
  async collectExport(userId: string, householdId: string | null) {
    const db = PostgreSQLDatabase.getInstance()
    const [recipes, shoppingList, comments, members, household, friendships] = await Promise.all([
      db.all<Record<string, unknown>>('SELECT * FROM recipes WHERE user_id = $1 ORDER BY created_at, id', [userId]),
      db.all<Record<string, unknown>>('SELECT * FROM shopping_lists WHERE user_id = $1 ORDER BY created_at, id', [userId]),
      db.all<Record<string, unknown>>(
        `SELECT c.id, c.recipe_id, r.name AS recipe_name, c.body, c.image_id, c.created_at
           FROM recipe_comments c LEFT JOIN recipes r ON r.id = c.recipe_id
          WHERE c.user_id = $1 ORDER BY c.created_at, c.id`, [userId]),
      householdId
        ? db.all<Record<string, unknown>>('SELECT username, display_name FROM users WHERE household_id = $1 ORDER BY created_at, id', [householdId])
        : [],
      householdId ? db.get<Record<string, unknown>>('SELECT id, name, created_at FROM households WHERE id = $1', [householdId]) : undefined,
      householdId
        ? db.all<Record<string, unknown>>(
            `SELECT f.id, f.status, f.requested_by_household = $1 AS requested_by_my_household, f.requested_by_user = $2 AS requested_by_me,
                    f.created_at, f.responded_at, h.id AS other_household_id, h.name AS other_household_name
               FROM household_friendships f
               JOIN households h ON h.id = CASE WHEN f.household_a = $1 THEN f.household_b ELSE f.household_a END
              WHERE f.household_a = $1 OR f.household_b = $1 ORDER BY f.created_at, f.id`, [householdId, userId])
        : []
    ])
    return { recipes, shoppingList, comments, members, household, friendships }
  }
}
