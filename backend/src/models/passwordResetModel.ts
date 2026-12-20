import { randomUUID } from 'crypto'
import { PostgreSQLDatabase } from './database-pg'

export interface PasswordResetTokenRow {
  id: string
  user_id: string
  token_hash: string
  expires_at: Date
  used_at: Date | null
  created_at: Date
}

export const passwordResetModel = {
  /** Store a new token hash for a user, replacing any earlier unused tokens. */
  async create(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    await this.deleteUnusedForUser(userId)
    await db.run(
      'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
      [randomUUID(), userId, tokenHash, expiresAt]
    )
  },

  /** Invalidate a user's outstanding (unused) reset tokens, e.g. when their email changes. */
  async deleteUnusedForUser(userId: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    await db.run('DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL', [userId])
  },

  /**
   * Atomically claim an unused, unexpired token: marks it used and returns its row,
   * or null if no such token exists. Two concurrent requests cannot both claim it.
   */
  async consume(tokenHash: string): Promise<PasswordResetTokenRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<PasswordResetTokenRow>(
      `UPDATE password_reset_tokens
          SET used_at = now()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
        RETURNING *`,
      [tokenHash]
    )
    return row || null
  }
}
