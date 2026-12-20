import { Pool, Client, PoolClient } from 'pg'
import { logger } from '../utils/logger'
import { ensureUsernames } from './usernameBackfill'

/**
 * Database name for this process. NODE_ENV=test never touches the live DB:
 * uses DB_NAME if it ends with `_test`, otherwise `recipeapp_test`.
 */
export function resolveDbName(): string {
  const configured = process.env.DB_NAME || 'recipeapp'
  if (process.env.NODE_ENV === 'test') {
    return configured.endsWith('_test') ? configured : 'recipeapp_test'
  }
  return configured
}

/** Anything that can run a query: the pool wrapper or a transaction client. */
export interface Queryable {
  query(text: string, params?: any[]): Promise<any>
}

export class PostgreSQLDatabase {
  private static instance: PostgreSQLDatabase
  private pool: Pool | null = null

  private constructor() {}

  static getInstance(): PostgreSQLDatabase {
    if (!PostgreSQLDatabase.instance) {
      PostgreSQLDatabase.instance = new PostgreSQLDatabase()
    }
    return PostgreSQLDatabase.instance
  }

  async initialize(): Promise<void> {
    const config = {
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      database: resolveDbName(),
      user: process.env.DB_USER || 'recipeapp_user',
      password: process.env.DB_PASSWORD || 'recipeapp123',
      max: 20, // Maximum number of clients in the pool
      idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
      connectionTimeoutMillis: 2000, // Return an error after 2 seconds if connection could not be established
    }

    this.pool = new Pool(config)
    // Without a listener, losing an idle connection (e.g. PostgreSQL restarting) crashes the process.
    // The pool drops the broken client and reconnects on the next query.
    this.pool.on('error', error => logger.error('Idle PostgreSQL connection lost:', error.message))

    // Test the connection
    try {
      const client = await this.pool.connect()
      logger.info(`Connected to PostgreSQL database: ${config.database}`)
      client.release()
      await this.createTables()
      await ensureUsernames(this)
    } catch (error) {
      logger.error('Failed to connect to PostgreSQL:', error)
      throw error
    }
  }

  private async createTables(): Promise<void> {
    const client = await this.pool!.connect()

    try {
      await client.query('BEGIN')

      // Households table (created first due to foreign key dependency)
      const createHouseholdsTable = `
        CREATE TABLE IF NOT EXISTS households (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          invite_code TEXT UNIQUE,
          created_by TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `

      // Users table
      const createUsersTable = `
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE,
          password_hash TEXT NOT NULL,
          display_name TEXT NOT NULL,
          household_id TEXT,
          google_id TEXT UNIQUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (household_id) REFERENCES households(id)
        )
      `

      // Sessions table for express-session (connect-pg-simple will create this automatically)
      // We don't need to create this table as connect-pg-simple handles it

      // Recipes table
      const createRecipesTable = `
        CREATE TABLE IF NOT EXISTS recipes (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT NOT NULL,
          prep_time_minutes INTEGER NOT NULL,
          cook_time_minutes INTEGER,
          total_time_minutes INTEGER,
          servings INTEGER NOT NULL,
          ingredients TEXT NOT NULL,
          instructions TEXT NOT NULL,
          image TEXT,
          image_sizes TEXT,
          source_url TEXT,
          visibility TEXT NOT NULL DEFAULT 'friends' CHECK (visibility IN ('household', 'friends', 'public')),
          user_id TEXT,
          household_id TEXT,
          copied_from TEXT,
          ai_enhanced_notes TEXT,
          tags TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id),
          FOREIGN KEY (household_id) REFERENCES households(id),
          FOREIGN KEY (copied_from) REFERENCES recipes(id) ON DELETE SET NULL
        )
      `

      // Shopping Lists table
      const createShoppingListsTable = `
        CREATE TABLE IF NOT EXISTS shopping_lists (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          household_id TEXT,
          ingredient TEXT NOT NULL,
          description TEXT,
          quantity TEXT,
          unit TEXT,
          recipe_id TEXT,
          recipe_name TEXT,
          category TEXT DEFAULT 'OTHER',
          display_name TEXT,
          is_completed BOOLEAN DEFAULT false,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id),
          FOREIGN KEY (household_id) REFERENCES households(id),
          FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE SET NULL
        )
      `

      // Idempotency records for shopping list writes (offline outbox replays)
      const createShoppingListOpsTable = `
        CREATE TABLE IF NOT EXISTS shopping_list_ops (
          op_id uuid NOT NULL,
          user_id text NOT NULL,
          response jsonb NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (op_id, user_id)
        )
      `

      // One-time password reset tokens (only a SHA-256 hash of the token is stored)
      const createPasswordResetTokensTable = `
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at timestamptz NOT NULL,
          used_at timestamptz,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `

      // Blocked IPs table for security
      const createBlockedIPsTable = `
        CREATE TABLE IF NOT EXISTS blocked_ips (
          id SERIAL PRIMARY KEY,
          ip_address TEXT NOT NULL UNIQUE,
          blocked_reason TEXT NOT NULL,
          blocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          first_attempt_path TEXT,
          attempt_count INTEGER DEFAULT 1
        )
      `

      // Create indexes for better performance
      const createIndexes = [
        'CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)',
        'CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id)',
        'CREATE INDEX IF NOT EXISTS idx_recipes_user_id ON recipes(user_id)',
        'CREATE INDEX IF NOT EXISTS idx_recipes_household_id ON recipes(household_id)',
        'CREATE INDEX IF NOT EXISTS idx_shopping_lists_user_id ON shopping_lists(user_id)',
        'CREATE INDEX IF NOT EXISTS idx_shopping_lists_household_id ON shopping_lists(household_id)',
        'CREATE INDEX IF NOT EXISTS idx_shopping_lists_is_completed ON shopping_lists(is_completed)',
        'CREATE INDEX IF NOT EXISTS idx_shopping_lists_recipe_id ON shopping_lists(recipe_id)',
        'CREATE INDEX IF NOT EXISTS idx_shopping_lists_category ON shopping_lists(category)',
        'CREATE INDEX IF NOT EXISTS idx_blocked_ips_ip_address ON blocked_ips(ip_address)',
      ]

      // Execute table creation
      await client.query(createHouseholdsTable)
      await client.query(createUsersTable)
      await client.query(createRecipesTable)
      await client.query(createShoppingListsTable)
      await client.query(createShoppingListOpsTable)
      await client.query('CREATE INDEX IF NOT EXISTS idx_shopping_list_ops_created_at ON shopping_list_ops(created_at)')
      await client.query(createBlockedIPsTable)
      await client.query(createPasswordResetTokensTable)
      await client.query('CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id ON password_reset_tokens(user_id)')

      // Create indexes
      for (const indexQuery of createIndexes) {
        await client.query(indexQuery)
      }

      // Email is optional (username-only accounts; also in migrations/20261220_01_optional_email.sql); UNIQUE still allows many NULLs
      await client.query('ALTER TABLE users ALTER COLUMN email DROP NOT NULL')

      // Add image_sizes column if it doesn't exist (for migration)
      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS image_sizes TEXT
      `)

      // Add description column to shopping_lists if it doesn't exist (for migration)
      await client.query(`
        ALTER TABLE shopping_lists
        ADD COLUMN IF NOT EXISTS description TEXT
      `)

      // Add category and display_name columns to shopping_lists if they don't exist (for migration)
      await client.query(`
        ALTER TABLE shopping_lists
        ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'OTHER'
      `)

      await client.query(`
        ALTER TABLE shopping_lists
        ADD COLUMN IF NOT EXISTS display_name TEXT
      `)

      // Add original input tracking columns to recipes table (for migration)
      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS original_scraped_data TEXT
      `)

      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS original_text_input TEXT
      `)

      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS import_additional_context TEXT
      `)

      // Chef's notes are stale after a re-import from source
      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS ai_notes_stale BOOLEAN NOT NULL DEFAULT false
      `)

      // Add language column to recipes table (for migration)
      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS language VARCHAR(2)
      `)

      // Blur placeholder for recipe images (also in migrations/20261218_02_add_blur_data_url.sql)
      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS blur_data_url TEXT
      `)

      // Share links (also in migrations/20261219_03_recipe_share_links.sql):
      // secret that lets anyone with the link view a non-public recipe
      await client.query(`
        ALTER TABLE recipes
        ADD COLUMN IF NOT EXISTS share_token TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '')
      `)

      // copied_from must not block deleting the original: make the FK ON DELETE SET NULL (idempotent)
      await client.query(`
        DO $$
        DECLARE fk RECORD;
        BEGIN
          SELECT c.conname, c.confdeltype INTO fk
          FROM pg_constraint c
          WHERE c.conrelid = 'recipes'::regclass
            AND c.contype = 'f'
            AND c.confrelid = 'recipes'::regclass
            AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
                                  WHERE attrelid = 'recipes'::regclass AND attname = 'copied_from')];
          IF fk.conname IS NULL THEN
            ALTER TABLE recipes ADD CONSTRAINT recipes_copied_from_fkey
              FOREIGN KEY (copied_from) REFERENCES recipes(id) ON DELETE SET NULL;
          ELSIF fk.confdeltype <> 'n' THEN
            EXECUTE format('ALTER TABLE recipes DROP CONSTRAINT %I', fk.conname);
            ALTER TABLE recipes ADD CONSTRAINT recipes_copied_from_fkey
              FOREIGN KEY (copied_from) REFERENCES recipes(id) ON DELETE SET NULL;
          END IF;
        END $$;
      `)

      // Recipe visibility replaces is_public (also in migrations/20261219_06_recipe_visibility.sql).
      // One statement, so it is atomic and repeatable. Order matters: the column is added WITHOUT a default
      // (a default would label every existing row 'friends'), rows are converted from is_public only while that
      // column still exists and only where visibility is still NULL, then the default, NOT NULL and CHECK are
      // set, and only then is is_public dropped. A second run (or a restart) finds nothing left to convert.
      await client.query(`
        DO $$
        BEGIN
          ALTER TABLE recipes ADD COLUMN IF NOT EXISTS visibility TEXT;
          IF EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = current_schema() AND table_name = 'recipes' AND column_name = 'is_public') THEN
            UPDATE recipes SET visibility = CASE WHEN is_public IS TRUE THEN 'public' ELSE 'household' END
              WHERE visibility IS NULL;
          END IF;
          ALTER TABLE recipes ALTER COLUMN visibility SET DEFAULT 'friends';
          ALTER TABLE recipes ALTER COLUMN visibility SET NOT NULL;
          IF NOT EXISTS (SELECT 1 FROM pg_constraint
                         WHERE conrelid = 'recipes'::regclass AND conname = 'recipes_visibility_check') THEN
            ALTER TABLE recipes ADD CONSTRAINT recipes_visibility_check
              CHECK (visibility IN ('household', 'friends', 'public'));
          END IF;
          DROP INDEX IF EXISTS idx_recipes_is_public;
          DROP INDEX IF EXISTS idx_recipes_public_created;
          ALTER TABLE recipes DROP COLUMN IF EXISTS is_public;
        END $$;
      `)
      await client.query('CREATE INDEX IF NOT EXISTS idx_recipes_visibility_created ON recipes (visibility, created_at DESC, id)')
      // "Save to my recipes" looks up existing copies by copied_from (also in migrations/20261219_07_recipe_copied_from_index.sql)
      await client.query('CREATE INDEX IF NOT EXISTS idx_recipes_copied_from ON recipes (copied_from)')

      // Deleting a recipe must not be blocked by shopping list items that mention it: the item stays, minus the link
      // (recipe_name stays on the item). Also in migrations/20261219_06_recipe_visibility.sql.
      await client.query(`
        DO $$
        DECLARE fk RECORD;
        BEGIN
          SELECT c.conname, c.confdeltype INTO fk
          FROM pg_constraint c
          WHERE c.conrelid = 'shopping_lists'::regclass
            AND c.contype = 'f'
            AND c.confrelid = 'recipes'::regclass
            AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
                                  WHERE attrelid = 'shopping_lists'::regclass AND attname = 'recipe_id')];
          IF fk.conname IS NULL THEN
            ALTER TABLE shopping_lists ADD CONSTRAINT shopping_lists_recipe_id_fkey
              FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE SET NULL;
          ELSIF fk.confdeltype <> 'n' THEN
            EXECUTE format('ALTER TABLE shopping_lists DROP CONSTRAINT %I', fk.conname);
            ALTER TABLE shopping_lists ADD CONSTRAINT shopping_lists_recipe_id_fkey
              FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE SET NULL;
          END IF;
        END $$;
      `)

      // Usernames (also in migrations/20261219_04_usernames.sql). The column is added nullable
      // here; ensureUsernames() backfills it right after and then sets NOT NULL.
      await client.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT')
      await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (lower(username))')
      await client.query('CREATE INDEX IF NOT EXISTS idx_users_username_prefix ON users (lower(username) text_pattern_ops)')

      // Friendships (also in migrations/20261219_05_friendships.sql).
      // friend_code is a per-household secret for the shareable friend link; it is separate from invite_code
      // (which joins a household). The default gives every new household a code, and the UPDATE below fills
      // households created before this existed.
      await client.query(`
        ALTER TABLE households
        ADD COLUMN IF NOT EXISTS friend_code TEXT DEFAULT substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)
      `)
      await client.query(`UPDATE households SET friend_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20) WHERE friend_code IS NULL`)
      await client.query('ALTER TABLE households ALTER COLUMN friend_code SET NOT NULL')
      await client.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_households_friend_code ON households (friend_code)')
      // The pair is stored ordered (household_a < household_b, byte order so it matches JS string comparison)
      await client.query(`
        CREATE TABLE IF NOT EXISTS household_friendships (
          id TEXT PRIMARY KEY,
          household_a TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
          household_b TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
          status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
          requested_by_household TEXT NOT NULL,
          requested_by_user TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          responded_at TIMESTAMPTZ,
          CHECK (household_a COLLATE "C" < household_b COLLATE "C"),
          CHECK (requested_by_household IN (household_a, household_b)),
          UNIQUE (household_a, household_b)
        )
      `)
      await client.query('CREATE INDEX IF NOT EXISTS idx_household_friendships_a ON household_friendships (household_a)')
      await client.query('CREATE INDEX IF NOT EXISTS idx_household_friendships_b ON household_friendships (household_b)')

      // Recipe comments (also in migrations/20261219_08_recipe_comments.sql)
      await client.query(`
        CREATE TABLE IF NOT EXISTS recipe_comments (
          id TEXT PRIMARY KEY,
          recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `)
      await client.query('CREATE INDEX IF NOT EXISTS idx_recipe_comments_recipe_created ON recipe_comments (recipe_id, created_at)')

      // Comment photos (also in migrations/20261219_09_comment_photos.sql)
      await client.query('ALTER TABLE recipe_comments ADD COLUMN IF NOT EXISTS image_id TEXT')
      await client.query('ALTER TABLE recipe_comments DROP CONSTRAINT IF EXISTS recipe_comments_body_check')
      await client.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'recipe_comments_content_check' AND conrelid = 'recipe_comments'::regclass) THEN
            ALTER TABLE recipe_comments ADD CONSTRAINT recipe_comments_content_check
              CHECK (char_length(body) <= 1000 AND (char_length(body) >= 1 OR image_id IS NOT NULL));
          END IF;
        END $$
      `)

      await client.query('COMMIT')
      logger.info('PostgreSQL tables and indexes created successfully')
    } catch (error) {
      await client.query('ROLLBACK')
      logger.error('Error creating tables:', error)
      throw error
    } finally {
      client.release()
    }
  }

  async query(text: string, params: any[] = []): Promise<any> {
    if (!this.pool) throw new Error('Database not initialized')

    const client = await this.pool.connect()
    try {
      const result = await client.query(text, params)
      return result
    } finally {
      client.release()
    }
  }

  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    if (!this.pool) throw new Error('Database not initialized')
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const out = await fn(client)
      await client.query('COMMIT')
      return out
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  }

  async run(sql: string, params: any[] = []): Promise<void> {
    await this.query(sql, params)
  }

  async get<T>(sql: string, params: any[] = []): Promise<T | undefined> {
    const result = await this.query(sql, params)
    return result.rows[0] as T | undefined
  }

  async all<T>(sql: string, params: any[] = []): Promise<T[]> {
    const result = await this.query(sql, params)
    return result.rows as T[]
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end()
      this.pool = null
      logger.info('PostgreSQL connection pool closed')
    }
  }
}