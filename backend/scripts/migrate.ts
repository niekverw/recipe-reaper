/**
 * Minimal SQL migration runner.
 *   npm run migrate            apply pending migrations/*.sql (lexical order, one transaction each)
 *   npm run migrate:dry        list pending migrations only
 *   npm run migrate:baseline   record LEGACY files (no YYYYMMDD_ prefix) as applied WITHOUT running them
 *                              (once, on DBs where the old loose files were applied by hand).
 *                              Dated (^\d{8}_) migrations are never baselined; they always run.
 * Use NODE_ENV=test to target the test database (recipeapp_test).
 */
import fs from 'fs'
import path from 'path'
import { Client } from 'pg'
import { pgConfig } from './db-config'

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations')

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const baseline = process.argv.includes('--baseline')
  const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort()

  const cfg = pgConfig()
  const client = new Client(cfg)
  await client.connect()
  console.log(`Database: ${cfg.database}${dryRun ? ' (dry run)' : ''}`)
  try {
    if (!dryRun) {
      await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY, applied_at timestamptz DEFAULT now())`)
    }
    const exists = (await client.query(`SELECT to_regclass('schema_migrations') AS t`)).rows[0].t
    const applied = new Set<string>(
      exists ? (await client.query('SELECT filename FROM schema_migrations')).rows.map(r => r.filename) : []
    )
    const pending = files.filter(f => !applied.has(f))
    if (pending.length === 0) return console.log('Nothing to do: no pending migrations.')

    if (dryRun) {
      console.log(`Pending (${pending.length}):`)
      pending.forEach(f => console.log(`  ${f}`))
      return
    }
    for (const f of pending) {
      if (baseline) {
        if (/^\d{8}_/.test(f)) {
          console.log(`skipped   ${f} (dated migration, will run)`)
          continue
        }
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING', [f])
        console.log(`baselined ${f}`)
        continue
      }
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8')
      try {
        await client.query('BEGIN')
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [f])
        await client.query('COMMIT')
        console.log(`applied   ${f}`)
      } catch (err) {
        await client.query('ROLLBACK')
        console.error(`FAILED    ${f}:`, (err as Error).message)
        process.exitCode = 1
        return
      }
    }
  } finally {
    await client.end()
  }
}

main().catch(e => { console.error(e); process.exit(1) })
