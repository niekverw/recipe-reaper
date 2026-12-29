import { Request, Response, NextFunction } from 'express'
import { PostgreSQLDatabase } from '../models/database-pg'
import { createError } from '../middleware/errorHandler'
import { ingredientParser } from '../utils/ingredientParser'
import { ShoppingListService, ShoppingListItem } from '../services/shoppingListService'
import { randomUUID } from 'crypto'
import { User } from '../types/user'

interface AddToShoppingListRequest {
  ingredients: string[]
  recipeId?: string
  recipeName?: string
  scale?: number
  clientId?: string
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const mapRow = (r: any) => ({
  id: r.id,
  userId: r.user_id,
  householdId: r.household_id,
  ingredient: r.ingredient,
  description: r.description,
  quantity: r.quantity,
  unit: r.unit,
  category: r.category,
  displayName: r.display_name,
  recipeId: r.recipe_id,
  recipeName: r.recipe_name,
  isCompleted: r.is_completed,
  createdAt: r.created_at,
  updatedAt: r.updated_at
})

export const shoppingListController = {
  async getShoppingList(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const db = PostgreSQLDatabase.getInstance()

      // Get shopping list items for user's household (if they have one) or just for the user
      const query = user.householdId
        ? `SELECT * FROM shopping_lists WHERE household_id = $1 ORDER BY created_at DESC`
        : `SELECT * FROM shopping_lists WHERE user_id = $1 AND household_id IS NULL ORDER BY created_at DESC`

      const params = user.householdId ? [user.householdId] : [user.id]
      const result = await db.all(query, params)

      // Map database fields to camelCase for frontend
      const mappedResult = result.map((item: any) => ({
        id: item.id,
        userId: item.user_id,
        householdId: item.household_id,
        ingredient: item.ingredient,
        description: item.description,
        quantity: item.quantity,
        unit: item.unit,
        category: item.category,
        displayName: item.display_name,
        recipeId: item.recipe_id,
        recipeName: item.recipe_name,
        isCompleted: item.is_completed,
        createdAt: item.created_at,
        updatedAt: item.updated_at
      }))

      res.json(mappedResult)
    } catch (error) {
      next(error)
    }
  },

  async addToShoppingList(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const { ingredients, recipeId, recipeName, scale = 1, clientId }: AddToShoppingListRequest = req.body

      const validation = ShoppingListService.validateAddToShoppingListRequest(req.body)
      if (!validation.isValid) {
        throw createError(`Validation error: ${validation.errors.join(', ')}`, 400)
      }
      if (clientId !== undefined && (typeof clientId !== 'string' || !UUID_RE.test(clientId))) {
        throw createError('clientId must be a UUID', 400)
      }
      const rawKey = req.get('Idempotency-Key')
      if (rawKey !== undefined && !UUID_RE.test(rawKey)) {
        throw createError('Idempotency-Key must be a UUID', 400)
      }
      const opId = rawKey ? rawKey.toLowerCase() : undefined

      const db = PostgreSQLDatabase.getInstance()

      const { status, body } = await db.transaction(async (client) => {
        if (opId) {
          // Serialize concurrent requests carrying the same key
          await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sl-op:${user.id}:${opId}`])
          const prior = await client.query(
            'SELECT response FROM shopping_list_ops WHERE op_id = $1 AND user_id = $2',
            [opId, user.id]
          )
          if (prior.rows[0]) {
            return prior.rows[0].response as { status: number; body: any }
          }
        }

        const existingQuery = user.householdId
          ? `SELECT * FROM shopping_lists WHERE household_id = $1`
          : `SELECT * FROM shopping_lists WHERE user_id = $1 AND household_id IS NULL`
        const existingParams = user.householdId ? [user.householdId] : [user.id]
        const existingItems = (await client.query(existingQuery, existingParams)).rows as ShoppingListItem[]

        // Categorize in the recipe's language when the items come from a recipe
        let recipeLanguage: string | null = null
        if (recipeId && UUID_RE.test(recipeId)) {
          const recipeRow = await client.query('SELECT language FROM recipes WHERE id = $1', [recipeId])
          recipeLanguage = recipeRow.rows[0]?.language ?? null
        }

        const result = await ShoppingListService.processIngredientsForAddition(
          ingredients,
          existingItems,
          scale,
          { recipeLanguage, userLanguage: user.defaultTranslationLanguage }
        )

        const addedItems: any[] = []
        const updatedItems: any[] = []

        for (const itemData of result.itemsToAdd) {
          let itemId: string = randomUUID()
          if (clientId && result.itemsToAdd.length === 1) {
            const taken = await client.query('SELECT 1 FROM shopping_lists WHERE id = $1', [clientId])
            if (taken.rowCount === 0) itemId = clientId
          }
          const now = new Date().toISOString()
          const item = {
            ...itemData,
            userId: user.id,
            householdId: user.householdId,
            recipeId: recipeId || undefined,
            recipeName: recipeName || undefined,
            createdAt: now,
            updatedAt: now
          }

          await client.query(
            `INSERT INTO shopping_lists (
              id, user_id, household_id, ingredient, description, quantity, unit,
              category, display_name, recipe_id, recipe_name, is_completed, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
            [
              itemId, item.userId, item.householdId, item.ingredient, item.description,
              item.quantity, item.unit, item.category, item.displayName, item.recipeId, item.recipeName,
              item.isCompleted, item.createdAt, item.updatedAt
            ]
          )

          addedItems.push({
            id: itemId,
            userId: item.userId,
            householdId: item.householdId,
            ingredient: item.ingredient,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            category: item.category,
            displayName: item.displayName,
            recipeId: item.recipeId,
            recipeName: item.recipeName,
            isCompleted: item.isCompleted,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt
          })
        }

        for (const updateData of result.itemsToUpdate) {
          const now = new Date().toISOString()
          const upd = await client.query(
            `UPDATE shopping_lists SET ingredient = $1, quantity = $2, updated_at = $3 WHERE id = $4 RETURNING *`,
            [updateData.newIngredient, updateData.newQuantity, now, updateData.item.id]
          )
          updatedItems.push(mapRow(upd.rows[0]))
        }

        const addedCount = addedItems.length
        const updatedCount = updatedItems.length
        const skippedCount = result.skippedCount

        let message = `Added ${addedCount} item(s) to shopping list`
        if (updatedCount > 0) message += `, updated ${updatedCount} item(s)`
        if (skippedCount > 0) message += `, skipped ${skippedCount} duplicate(s)`

        // Map the client's optimistic id to the real row id (also when merged into an existing row)
        const idMap: Record<string, string> = {}
        const touched = [...addedItems, ...updatedItems]
        if (clientId && ingredients.length === 1 && touched.length === 1) {
          idMap[clientId] = touched[0].id
        } else if (clientId && ingredients.length === 1 && result.skippedItems.length === 1) {
          // Skipped as a duplicate: later changes to the client's line belong to the existing row
          idMap[clientId] = result.skippedItems[0].id
        }

        const out = {
          status: 201,
          body: {
            message,
            items: touched,
            idMap,
            totalRequested: ingredients.length,
            added: addedCount,
            updated: updatedCount,
            skipped: skippedCount
          }
        }

        if (opId) {
          await client.query(
            'INSERT INTO shopping_list_ops (op_id, user_id, response) VALUES ($1, $2, $3::jsonb)',
            [opId, user.id, JSON.stringify(out)]
          )
          // Opportunistic prune of old records
          await client.query(
            `DELETE FROM shopping_list_ops WHERE ctid IN (
               SELECT ctid FROM shopping_list_ops WHERE created_at < now() - interval '7 days' LIMIT 100)`
          )
        }
        return out
      })

      res.status(status).json(body)
    } catch (error) {
      next(error)
    }
  },

  async updateShoppingListItem(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const { id } = req.params
      const { isCompleted } = req.body

      if (typeof isCompleted !== 'boolean') {
        throw createError('isCompleted must be a boolean', 400)
      }

      const db = PostgreSQLDatabase.getInstance()

      // Check if item exists and user has permission to modify it
      const checkQuery = user.householdId
        ? `SELECT * FROM shopping_lists WHERE id = $1 AND household_id = $2`
        : `SELECT * FROM shopping_lists WHERE id = $1 AND user_id = $2 AND household_id IS NULL`

      const checkParams = user.householdId ? [id, user.householdId] : [id, user.id]
      const existingItem = await db.get<ShoppingListItem>(checkQuery, checkParams)

      if (!existingItem) {
        throw createError('Shopping list item not found', 404)
      }

      // Update the item
      const now = new Date().toISOString()
      await db.run(
        `UPDATE shopping_lists SET is_completed = $1, updated_at = $2 WHERE id = $3`,
        [isCompleted, now, id]
      )

      // Return updated item
      const updatedItem = await db.get(
        `SELECT * FROM shopping_lists WHERE id = $1`,
        [id]
      )

      // Map database fields to camelCase for frontend
      const mappedItem = {
        id: (updatedItem as any).id,
        userId: (updatedItem as any).user_id,
        householdId: (updatedItem as any).household_id,
        ingredient: (updatedItem as any).ingredient,
        description: (updatedItem as any).description,
        quantity: (updatedItem as any).quantity,
        unit: (updatedItem as any).unit,
        category: (updatedItem as any).category,
        displayName: (updatedItem as any).display_name,
        recipeId: (updatedItem as any).recipe_id,
        recipeName: (updatedItem as any).recipe_name,
        isCompleted: (updatedItem as any).is_completed,
        createdAt: (updatedItem as any).created_at,
        updatedAt: (updatedItem as any).updated_at
      }

      res.json(mappedItem)
    } catch (error) {
      next(error)
    }
  },

  async deleteShoppingListItem(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const { id } = req.params
      const db = PostgreSQLDatabase.getInstance()

      // Check if item exists and user has permission to delete it
      const checkQuery = user.householdId
        ? `SELECT * FROM shopping_lists WHERE id = $1 AND household_id = $2`
        : `SELECT * FROM shopping_lists WHERE id = $1 AND user_id = $2 AND household_id IS NULL`

      const checkParams = user.householdId ? [id, user.householdId] : [id, user.id]
      const existingItem = await db.get<ShoppingListItem>(checkQuery, checkParams)

      if (!existingItem) {
        throw createError('Shopping list item not found', 404)
      }

      // Delete the item
      await db.run(`DELETE FROM shopping_lists WHERE id = $1`, [id])

      res.json({ message: 'Shopping list item deleted' })
    } catch (error) {
      next(error)
    }
  },

  async clearCompleted(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const db = PostgreSQLDatabase.getInstance()

      // Delete completed items for user's household or just the user
      const deleteQuery = user.householdId
        ? `DELETE FROM shopping_lists WHERE household_id = $1 AND is_completed = true`
        : `DELETE FROM shopping_lists WHERE user_id = $1 AND household_id IS NULL AND is_completed = true`

      const deleteParams = user.householdId ? [user.householdId] : [user.id]
      const result = await db.query(deleteQuery, deleteParams)

      res.json({
        message: `Cleared ${result.rowCount} completed item(s) from shopping list`
      })
    } catch (error) {
      next(error)
    }
  },

  async clearAll(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User | undefined
      if (!user) {
        throw createError('Authentication required', 401)
      }

      const db = PostgreSQLDatabase.getInstance()

      // Delete all items for user's household or just the user
      const deleteQuery = user.householdId
        ? `DELETE FROM shopping_lists WHERE household_id = $1`
        : `DELETE FROM shopping_lists WHERE user_id = $1 AND household_id IS NULL`

      const deleteParams = user.householdId ? [user.householdId] : [user.id]
      const result = await db.query(deleteQuery, deleteParams)

      res.json({
        message: `Cleared ${result.rowCount} item(s) from shopping list`
      })
    } catch (error) {
      next(error)
    }
  }
}