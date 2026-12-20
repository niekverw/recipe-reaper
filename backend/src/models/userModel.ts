import { randomUUID } from 'crypto'
import bcrypt from 'bcryptjs'
import { PostgreSQLDatabase, Queryable } from './database-pg'
import { User, CreateUserRequest, UserRow } from '../types/user'
import { normalizeEmail } from '../utils/email'
import { isEmailIdentifier } from '../utils/loginIdentifier'
import { generateUsername, generateThreeWordUsername, generateFallbackUsername, TWO_WORD_ATTEMPTS, THREE_WORD_ATTEMPTS, normalizeUsername } from '../utils/usernameGenerator'

export const USERNAME_INDEX = 'idx_users_username_lower'
export const EMAIL_CONSTRAINT = 'users_email_key'
// Two-word tries, then three-word tries, then a few random-hex names
const MAX_USERNAME_ATTEMPTS = TWO_WORD_ATTEMPTS + THREE_WORD_ATTEMPTS + 5

export class UsernameTakenError extends Error {
  constructor() {
    super('That username is already taken')
    this.name = 'UsernameTakenError'
  }
}

export class EmailTakenError extends Error {
  constructor(message = 'An account with this email already exists') {
    super(message)
    this.name = 'EmailTakenError'
  }
}

/** True for a unique violation on the username index (not e.g. a duplicate email). */
export function isUsernameConflict(error: unknown): boolean {
  const e = error as { code?: string; constraint?: string } | null
  return !!e && e.code === '23505' && e.constraint === USERNAME_INDEX
}

/** True for a unique violation on the email column. */
export function isEmailConflict(error: unknown): boolean {
  const e = error as { code?: string; constraint?: string } | null
  return !!e && e.code === '23505' && e.constraint === EMAIL_CONSTRAINT
}

/**
 * Run `insert` with a generated username, retrying with a new one when the username index
 * rejects it (another signup grabbed it first). Other errors, e.g. duplicate email, propagate.
 */
async function insertWithGeneratedUsername(insert: (username: string) => Promise<void>): Promise<string> {
  for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt++) {
    const username = attempt < TWO_WORD_ATTEMPTS ? generateUsername()
      : attempt < TWO_WORD_ATTEMPTS + THREE_WORD_ATTEMPTS ? generateThreeWordUsername() : generateFallbackUsername()
    try {
      await insert(username)
      return username
    } catch (error) {
      if (!isUsernameConflict(error)) throw error
    }
  }
  throw new Error('Could not generate a unique username')
}

export const userModel = {
  async findById(id: string): Promise<UserRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<UserRow>('SELECT * FROM users WHERE id = $1', [id])
    return row || null
  },

  async findByEmail(email: string): Promise<UserRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<UserRow>('SELECT * FROM users WHERE email = $1', [normalizeEmail(email)])
    return row || null
  },

  async findByGoogleId(googleId: string): Promise<UserRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<UserRow>('SELECT * FROM users WHERE google_id = $1', [googleId])
    return row || null
  },

  /** Case-insensitive username lookup. */
  async findByUsername(username: string): Promise<UserRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get<UserRow>('SELECT * FROM users WHERE lower(username) = $1', [normalizeUsername(username)])
    return row || null
  },

  /** Look up by login identifier: an email if it contains '@', otherwise a username. */
  async findByLoginIdentifier(identifier: string): Promise<UserRow | null> {
    return isEmailIdentifier(identifier) ? this.findByEmail(identifier) : this.findByUsername(identifier)
  },

  /** Create a user with the chosen username (caller validates). Blank email is stored as NULL. */
  async create(data: CreateUserRequest): Promise<User> {
    const db = PostgreSQLDatabase.getInstance()
    const id = randomUUID()
    const now = new Date().toISOString()
    const username = normalizeUsername(data.username)
    const email = data.email?.trim() ? normalizeEmail(data.email) : null
    const displayName = data.displayName ?? ''

    // Hash password
    const saltRounds = 12
    const passwordHash = await bcrypt.hash(data.password, saltRounds)

    try {
      await db.run(
        `INSERT INTO users (
          id, email, password_hash, display_name, username, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, email, passwordHash, displayName, username, now, now]
      )
    } catch (error) {
      if (isUsernameConflict(error)) throw new UsernameTakenError()
      if (isEmailConflict(error)) throw new EmailTakenError()
      throw error
    }

    return {
      id,
      email,
      displayName,
      username,
      hasPassword: true,
      defaultTranslationLanguage: undefined,
      createdAt: now,
      updatedAt: now
    }
  },

  /** True if another user already has this name (case-insensitive). */
  async usernameTaken(username: string, exceptUserId?: string): Promise<boolean> {
    const db = PostgreSQLDatabase.getInstance()
    const row = await db.get(
      'SELECT 1 AS taken FROM users WHERE lower(username) = $1 AND id <> $2',
      [normalizeUsername(username), exceptUserId ?? '']
    )
    return !!row
  },

  /** A generated handle nobody has right now (a race is still possible, writers handle 23505). */
  async suggestUsername(): Promise<string> {
    for (let i = 0; i < MAX_USERNAME_ATTEMPTS; i++) {
      const candidate = i < TWO_WORD_ATTEMPTS ? generateUsername()
      : i < TWO_WORD_ATTEMPTS + THREE_WORD_ATTEMPTS ? generateThreeWordUsername() : generateFallbackUsername()
      if (!(await this.usernameTaken(candidate))) return candidate
    }
    return generateFallbackUsername()
  },

  /**
   * Set the user's username (caller validates the format). Throws UsernameTakenError if
   * another user has it, including when a concurrent change wins the race.
   */
  async updateUsername(userId: string, username: string): Promise<UserRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const normalized = normalizeUsername(username)
    try {
      const result = await db.query(
        'UPDATE users SET username = $1, updated_at = $2 WHERE id = $3 RETURNING *',
        [normalized, new Date().toISOString(), userId]
      )
      return (result.rows[0] as UserRow | undefined) ?? null
    } catch (error) {
      if (isUsernameConflict(error)) throw new UsernameTakenError()
      throw error
    }
  },

  /** Set or remove (null) the user's email. Throws EmailTakenError on a duplicate. */
  async updateEmail(userId: string, email: string | null): Promise<UserRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    try {
      const result = await db.query(
        'UPDATE users SET email = $1, updated_at = $2 WHERE id = $3 RETURNING *',
        [email ? normalizeEmail(email) : null, new Date().toISOString(), userId]
      )
      return (result.rows[0] as UserRow | undefined) ?? null
    } catch (error) {
      if (isEmailConflict(error)) throw new EmailTakenError()
      throw error
    }
  },

  /** Set the user's display name (caller validates and normalizes it). */
  async updateDisplayName(userId: string, displayName: string): Promise<UserRow | null> {
    const db = PostgreSQLDatabase.getInstance()
    const result = await db.query(
      'UPDATE users SET display_name = $1, updated_at = $2 WHERE id = $3 RETURNING *',
      [displayName, new Date().toISOString(), userId]
    )
    return (result.rows[0] as UserRow | undefined) ?? null
  },

  async updateHousehold(userId: string, householdId: string | null): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    const now = new Date().toISOString()

    await db.run(
      'UPDATE users SET household_id = $1, updated_at = $2 WHERE id = $3',
      [householdId, now, userId]
    )
  },

  async getHouseholdMembers(householdId: string): Promise<UserRow[]> {
    const db = PostgreSQLDatabase.getInstance()
    const rows = await db.all<UserRow>(
      'SELECT * FROM users WHERE household_id = $1 ORDER BY created_at ASC',
      [householdId]
    )
    return rows
  },

  async createGoogleUser(data: { email: string; displayName: string; googleId: string }): Promise<User> {
    const db = PostgreSQLDatabase.getInstance()
    const id = randomUUID()
    const now = new Date().toISOString()
    const email = normalizeEmail(data.email)
    const displayName = data.displayName.trim()

    const sql = `
      INSERT INTO users (
        id, email, password_hash, display_name, google_id, username, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `

    const username = await insertWithGeneratedUsername(username => db.run(sql, [
      id,
      email,
      '', // Empty password hash for Google OAuth users
      displayName,
      data.googleId,
      username,
      now,
      now
    ]))

    return {
      id,
      email,
      displayName,
      username,
      googleId: data.googleId,
      hasPassword: false,
      defaultTranslationLanguage: undefined,
      createdAt: now,
      updatedAt: now
    }
  },

  async linkGoogleAccount(userId: string, googleId: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    const now = new Date().toISOString()

    await db.run(
      'UPDATE users SET google_id = $1, updated_at = $2 WHERE id = $3',
      [googleId, now, userId]
    )
  },

  async updatePassword(userId: string, newPassword: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    const passwordHash = await bcrypt.hash(newPassword, 12)
    await db.run(
      'UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3',
      [passwordHash, new Date().toISOString(), userId]
    )
  },

  async clearPassword(userId: string): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    await db.run(
      "UPDATE users SET password_hash = '', updated_at = $1 WHERE id = $2",
      [new Date().toISOString(), userId]
    )
  },

  /**
   * Delete the user's stored login sessions (log out other devices).
   * `except` keeps that session alive; `client` runs it inside a transaction.
   */
  async deleteSessions(userId: string, { except: exceptSessionId, client }: { except?: string; client?: Queryable } = {}): Promise<void> {
    const db = client ?? PostgreSQLDatabase.getInstance()
    // connect-pg-simple creates the table lazily; nothing to delete if it isn't there yet
    const exists = await db.query(`SELECT to_regclass('session') AS t`)
    if (!exists.rows[0]?.t) return
    await db.query(
      `DELETE FROM session WHERE sess->'passport'->>'user' = $1 AND sid <> $2`,
      [userId, exceptSessionId ?? '']
    )
  },

  async updateTranslationPreference(userId: string, language: string | null): Promise<void> {
    const db = PostgreSQLDatabase.getInstance()
    const now = new Date().toISOString()

    await db.run(
      'UPDATE users SET default_translation_language = $1, updated_at = $2 WHERE id = $3',
      [language, now, userId]
    )
  }
}

export function mapUserRowToUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    username: row.username,
    householdId: row.household_id || undefined,
    googleId: row.google_id || undefined,
    hasPassword: !!row.password_hash,
    defaultTranslationLanguage: row.default_translation_language || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}