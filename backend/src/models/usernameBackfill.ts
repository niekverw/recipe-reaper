import { generateUsername, generateThreeWordUsername, generateFallbackUsername, TWO_WORD_ATTEMPTS, THREE_WORD_ATTEMPTS } from '../utils/usernameGenerator'
import { logger } from '../utils/logger'

interface Db {
  query(text: string, params?: any[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

const MAX_ATTEMPTS = TWO_WORD_ATTEMPTS + THREE_WORD_ATTEMPTS + 5

async function assignUsername(db: Db, userId: string): Promise<void> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = attempt < TWO_WORD_ATTEMPTS ? generateUsername()
      : attempt < TWO_WORD_ATTEMPTS + THREE_WORD_ATTEMPTS ? generateThreeWordUsername() : generateFallbackUsername()
    try {
      await db.query('UPDATE users SET username = $1 WHERE id = $2 AND username IS NULL', [candidate, userId])
      return
    } catch (error: any) {
      // Name already taken (23505 on the username index): try another one
      if (error?.code !== '23505') throw error
    }
  }
  throw new Error(`Could not assign a username to user ${userId}`)
}

async function backfill(db: Db): Promise<number> {
  const { rows } = await db.query('SELECT id FROM users WHERE username IS NULL')
  for (const row of rows) await assignUsername(db, row.id)
  return rows.length
}

/**
 * Give every user without a username a generated one, then make the column NOT NULL.
 * Safe to run repeatedly and on a populated database. Called at startup after createTables().
 */
export async function ensureUsernames(db: Db): Promise<void> {
  const filled = await backfill(db)
  if (filled > 0) logger.info(`Assigned usernames to ${filled} existing users`)
  try {
    await db.query('ALTER TABLE users ALTER COLUMN username SET NOT NULL')
  } catch (error: any) {
    // 23502: a user without username appeared in between (e.g. an old instance still running); once more
    if (error?.code !== '23502') throw error
    await backfill(db)
    await db.query('ALTER TABLE users ALTER COLUMN username SET NOT NULL')
  }
}
