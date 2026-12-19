/**
 * Download recipes' external (http/https) images and store them locally via the standard pipeline.
 *   npm run localize:images [-- --dry-run]   (NODE_ENV=test or DB_NAME=... selects the database)
 * Per-recipe failures are logged and skipped. Idempotent: local images are never touched.
 */
import { Client } from 'pg'
import { pgConfig } from './db-config'
import { imageService } from '../src/services/imageService'

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const client = new Client(pgConfig())
  await client.connect()
  let candidates = 0, updated = 0, failed = 0
  try {
    const { rows } = await client.query(
      `SELECT id, name, image FROM recipes WHERE image ~* '^https?://' ORDER BY id`)
    for (const row of rows) {
      candidates++
      console.log(`${dryRun ? '[dry-run] ' : ''}${row.id} "${row.name}": ${row.image}`)
      if (dryRun) continue
      try {
        const r = await imageService.downloadAndStoreImageFromUrl(row.image)
        await client.query(
          `UPDATE recipes SET image = $1, image_sizes = $2, blur_data_url = $3 WHERE id = $4 AND image = $5`,
          [r.url, JSON.stringify(r.sizes), r.blurDataUrl || null, row.id, row.image])
        updated++
        console.log(`  -> ${r.url}`)
      } catch (e) { failed++; console.warn(`  failed ${row.id}:`, (e as Error).message) }
    }
    console.log(`${dryRun ? '[dry-run] ' : ''}candidates=${candidates} updated=${updated} failed=${failed}`)
  } finally {
    await client.end()
  }
}

main().catch(e => { console.error(e); process.exit(1) })
