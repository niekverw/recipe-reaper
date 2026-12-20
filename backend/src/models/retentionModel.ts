import { PostgreSQLDatabase } from './database-pg'

const db = () => PostgreSQLDatabase.getInstance()

const count = async (sql: string, params: unknown[] = []): Promise<number> => (await db().query(sql, params)).rowCount ?? 0

/** Deletes of data that has outlived its purpose; each returns the number of rows removed. */
export const retentionModel = {
  /** Reset tokens that expired, or were used, more than a day ago. */
  purgePasswordResetTokens: () => count(
    `DELETE FROM password_reset_tokens
      WHERE expires_at < now() - interval '1 day' OR used_at < now() - interval '1 day'`),

  /** Idempotency records of shopping list writes; offline replays older than this are not honoured. */
  purgeShoppingListOps: (days: number) => count(
    `DELETE FROM shopping_list_ops WHERE created_at < now() - make_interval(days => $1)`, [Math.floor(days)])
}
