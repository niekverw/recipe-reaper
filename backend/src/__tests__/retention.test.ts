import { randomUUID } from 'crypto'
import { PostgreSQLDatabase } from '../models/database-pg'
import { runRetentionCleanup, startRetentionJob } from '../services/retentionService'
import { registerUser } from './helpers/registerUser'

const db = () => PostgreSQLDatabase.getInstance()

describe('retention cleanup', () => {
  it('is not scheduled in tests', () => {
    expect(startRetentionJob()).toBeNull()
  })

  it('removes old reset tokens and shopping list ops but keeps recent ones and blocked IPs', async () => {
    const { user } = await registerUser()
    const token = (expires: string, used: string | null) => db().run(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at) VALUES ($1, $2, $3, now() + $4::interval, ${used ? 'now() + $5::interval' : 'NULL'})`,
      used ? [randomUUID(), user.id, randomUUID(), expires, used] : [randomUUID(), user.id, randomUUID(), expires])
    await token('-3 days', null)           // expired long ago: purged
    await token('-5 days', '-4 days')      // used long ago: purged
    await token('-1 hour', null)           // expired recently: kept
    await token('1 hour', null)            // still valid: kept
    await token('1 hour', '-1 hour')       // used recently: kept

    const op = (age: string) => db().run(
      `INSERT INTO shopping_list_ops (op_id, user_id, response, created_at) VALUES ($1, $2, '{}', now() - $3::interval)`, [randomUUID(), user.id, age])
    await op('31 days')
    await op('29 days')
    await op('1 hour')
    await db().run(`INSERT INTO blocked_ips (ip_address, blocked_reason, blocked_at) VALUES ($1, 'test', now() - interval '3 years') ON CONFLICT DO NOTHING`, ['203.0.113.77'])

    const result = await runRetentionCleanup()
    expect(result.passwordResetTokens).toBeGreaterThanOrEqual(2)
    expect(result.shoppingListOps).toBeGreaterThanOrEqual(1)
    const tokens = await db().get<{ n: string }>('SELECT COUNT(*) AS n FROM password_reset_tokens WHERE user_id = $1', [user.id])
    expect(Number(tokens!.n)).toBe(3)
    const ops = await db().get<{ n: string }>('SELECT COUNT(*) AS n FROM shopping_list_ops WHERE user_id = $1', [user.id])
    expect(Number(ops!.n)).toBe(2)
    expect(await db().get(`SELECT 1 FROM blocked_ips WHERE ip_address = '203.0.113.77'`)).toBeDefined()
    await db().run(`DELETE FROM blocked_ips WHERE ip_address = '203.0.113.77'`)
  })
})
