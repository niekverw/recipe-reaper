/**
 * Backfill recipes.blur_data_url for recipes with a local /uploads/ image.
 *   npm run backfill:blur [-- --dry-run]   (NODE_ENV=test targets recipeapp_test)
 * Idempotent: only touches rows where blur_data_url IS NULL.
 */
import fs from 'fs'
import path from 'path'
import { Client } from 'pg'
import { pgConfig } from './db-config'
import { imageService } from '../src/services/imageService'

const BATCH = 100
const UPLOADS_DIR = path.join(process.cwd(), 'data', 'uploads')

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const client = new Client(pgConfig())
  await client.connect()
  let updated = 0, missing = 0, failed = 0, candidates = 0
  let lastId = ''
  try {
    for (;;) {
      const { rows } = await client.query(
        `SELECT id, image FROM recipes
         WHERE blur_data_url IS NULL AND image LIKE '/uploads/%' AND id > $1
         ORDER BY id LIMIT $2`, [lastId, BATCH])
      if (rows.length === 0) break
      for (const row of rows) {
        lastId = row.id
        candidates++
        const file = path.join(UPLOADS_DIR, path.basename(row.image))
        if (!fs.existsSync(file)) { missing++; console.warn(`missing file for ${row.id}: ${row.image}`); continue }
        if (dryRun) continue
        try {
          const blur = await imageService.generateBlurPlaceholder(fs.readFileSync(file))
          await client.query('UPDATE recipes SET blur_data_url = $1 WHERE id = $2 AND blur_data_url IS NULL', [blur, row.id])
          updated++
        } catch (e) { failed++; console.warn(`failed ${row.id}:`, (e as Error).message) }
      }
    }
    console.log(`${dryRun ? '[dry-run] ' : ''}candidates=${candidates} updated=${updated} missingFile=${missing} failed=${failed}`)
  } finally {
    await client.end()
  }
}

main().catch(e => { console.error(e); process.exit(1) })
