import { randomUUID } from 'crypto'
import { PostgreSQLDatabase, Queryable } from './database-pg'
import { Household, CreateHouseholdRequest, HouseholdRow, HouseholdMember } from '../types/household'
import { userModel } from './userModel'

export class AlreadyInHouseholdError extends Error {
  constructor() {
    super('You are already a member of a household. Leave your current household first.')
  }
}

function generateInviteCode(): string {
  // Generate a 6-character invite code using uppercase letters and numbers
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let result = ''
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

/**
 * The shopping list is read by household once a user has one, so the items a household-less user already has
 * (household_id NULL) would become unreachable. Whoever puts a user into a household calls this in the same transaction.
 */
/** Locks the user row; true when they already have a household (callers then refuse, so two creations can't both win). */
async function hasHouseholdLocked(client: Queryable, userId: string): Promise<boolean> {
  const res = await client.query('SELECT household_id FROM users WHERE id = $1 FOR UPDATE', [userId])
  return Boolean(res.rows[0]?.household_id)
}

async function attachOwnShoppingItems(client: Queryable, userId: string, householdId: string) {
  await client.query('UPDATE shopping_lists SET household_id = $1 WHERE user_id = $2 AND household_id IS NULL', [householdId, userId])
}

export const householdModel = {
  async findById(id: string): Promise<HouseholdRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<HouseholdRow>('SELECT * FROM households WHERE id = $1', [id])
    return row || null
  },

  async findByInviteCode(inviteCode: string): Promise<HouseholdRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<HouseholdRow>('SELECT * FROM households WHERE invite_code = $1', [inviteCode])
    return row || null
  },

  async create(data: CreateHouseholdRequest, createdBy: string): Promise<Household> {
    const db = PostgreSQLDatabase.getInstance()
    const id = randomUUID()
    const now = new Date().toISOString()
    const inviteCode = generateInviteCode()

    const sql = `
      INSERT INTO households (
        id, name, invite_code, created_by, created_at
      ) VALUES ($1, $2, $3, $4, $5)
    `

    const params = [
      id,
      data.name.trim(),
      inviteCode,
      createdBy,
      now
    ]

    await db.transaction(async (client) => {
      if (await hasHouseholdLocked(client, createdBy)) throw new AlreadyInHouseholdError()
      await client.query(sql, params)
      // Add creator to household
      await client.query('UPDATE users SET household_id = $1, updated_at = $2 WHERE id = $3', [id, now, createdBy])
      await attachOwnShoppingItems(client, createdBy, id)
    })

    return {
      id,
      name: data.name.trim(),
      inviteCode,
      createdBy,
      createdAt: now
    }
  },

  async getWithMembers(id: string): Promise<Household | null> {
    const householdRow = await this.findById(id)
    if (!householdRow) return null

    const memberRows = await userModel.getHouseholdMembers(id)
    const members: HouseholdMember[] = memberRows.map(row => ({
      id: row.id,
      email: row.email,
      username: row.username,
      displayName: row.display_name,
      joinedAt: row.created_at
    }))

    return {
      id: householdRow.id,
      name: householdRow.name,
      inviteCode: householdRow.invite_code || undefined,
      createdBy: householdRow.created_by,
      createdAt: householdRow.created_at,
      members
    }
  },

  async addMember(householdId: string, userId: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    await db.transaction(async (client) => {
      if (await hasHouseholdLocked(client, userId)) throw new AlreadyInHouseholdError()
      await client.query('UPDATE users SET household_id = $1, updated_at = $2 WHERE id = $3', [householdId, new Date().toISOString(), userId])
      await attachOwnShoppingItems(client, userId, householdId)
    })
  },

  /**
   * Removes a user from their household. When that leaves the household empty, its friendships
   * (accepted and pending) are deleted so it no longer shows up in anyone's friend list.
   * The household row is locked so two members leaving at once can't both miss the "last one" check.
   */
  async removeMember(userId: string, householdId: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    await db.transaction(client => this.removeMemberIn(client, userId, householdId))
  },

  /** removeMember inside the caller's transaction; true when the household is now empty. */
  async removeMemberIn(client: Queryable, userId: string, householdId: string): Promise<boolean> {
    await client.query('SELECT id FROM households WHERE id = $1 FOR UPDATE', [householdId])
    await client.query(
      'UPDATE users SET household_id = NULL, updated_at = $1 WHERE id = $2 AND household_id = $3',
      [new Date().toISOString(), userId, householdId]
    )
    const left = await client.query('SELECT 1 FROM users WHERE household_id = $1 LIMIT 1', [householdId])
    if (left.rowCount > 0) {
      // The creator left: the earliest remaining member takes over (they can regenerate the invite code)
      await client.query(
        `UPDATE households SET created_by = (SELECT id FROM users WHERE household_id = $1 ORDER BY created_at, id LIMIT 1)
          WHERE id = $1 AND created_by = $2`,
        [householdId, userId]
      )
      return false
    }
    await client.query(
      'DELETE FROM household_friendships WHERE household_a = $1 OR household_b = $1',
      [householdId]
    )
    // Nobody is left to share the list with: the leaver takes their items along to their next household
    await client.query('UPDATE shopping_lists SET household_id = NULL WHERE household_id = $1 AND user_id = $2', [householdId, userId])
    return true
  },

  /** Deletes an empty household (after removeMemberIn returned true) and detaches what still points at it. */
  async deleteEmptyIn(client: Queryable, householdId: string): Promise<void> {
    // Nobody can see leftover shared-list rows any more: delete them instead of letting them re-attach to someone later
    await client.query('DELETE FROM shopping_lists WHERE household_id = $1', [householdId])
    await client.query('UPDATE recipes SET household_id = NULL WHERE household_id = $1', [householdId])
    await client.query('DELETE FROM households WHERE id = $1', [householdId])
  },

  /**
   * The user's household id; creates a personal "My kitchen" household first if they have none
   * (friend actions need a household). The user row is locked so concurrent calls make only one.
   */
  async ensureHousehold(userId: string): Promise<string> {
    const db = PostgreSQLDatabase.getInstance()
    return db.transaction(async (client) => {
      const res = await client.query('SELECT household_id FROM users WHERE id = $1 FOR UPDATE', [userId])
      if (res.rowCount === 0) throw new Error('User not found')
      if (res.rows[0].household_id) return res.rows[0].household_id as string

      const id = randomUUID()
      await client.query(
        'INSERT INTO households (id, name, invite_code, created_by, created_at) VALUES ($1, $2, $3, $4, $5)',
        [id, 'My kitchen', generateInviteCode(), userId, new Date().toISOString()]
      )
      await client.query('UPDATE users SET household_id = $1, updated_at = $2 WHERE id = $3', [id, new Date().toISOString(), userId])
      await attachOwnShoppingItems(client, userId, id)
      return id
    })
  },

  async regenerateInviteCode(householdId: string): Promise<string> {
    const db = PostgreSQLDatabase.getInstance()
    const newInviteCode = generateInviteCode()

    await db.run(
      'UPDATE households SET invite_code = $1 WHERE id = $2',
      [newInviteCode, householdId]
    )

    return newInviteCode
  }
}