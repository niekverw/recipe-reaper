import { retentionModel } from '../models/retentionModel'
import { logger } from '../utils/logger'

/**
 * The idempotency window of a shopping list write. The write path already trims records older than 7 days
 * as it goes, so 30 days only catches what that opportunistic cleanup misses (idle users).
 */
export const SHOPPING_LIST_OPS_RETENTION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * blocked_ips has no expiry (blocks are permanent security decisions, mirrored to Cloudflare), so it is not purged here.
 * Sessions are pruned by connect-pg-simple itself.
 */
export async function runRetentionCleanup(): Promise<{ passwordResetTokens: number; shoppingListOps: number }> {
  const result = {
    passwordResetTokens: await retentionModel.purgePasswordResetTokens(),
    shoppingListOps: await retentionModel.purgeShoppingListOps(SHOPPING_LIST_OPS_RETENTION_DAYS)
  }
  logger.info(`Retention cleanup removed ${result.passwordResetTokens} reset tokens, ${result.shoppingListOps} shopping list ops`)
  return result
}

/** Runs the cleanup shortly after startup and then daily. Not started in tests (call runRetentionCleanup directly). */
export function startRetentionJob(): NodeJS.Timeout | null {
  if (process.env.NODE_ENV === 'test') return null
  const run = () => runRetentionCleanup().catch(error => logger.error('Retention cleanup failed:', error))
  setTimeout(run, 60 * 1000).unref()
  const timer = setInterval(run, DAY_MS)
  timer.unref()
  return timer
}
