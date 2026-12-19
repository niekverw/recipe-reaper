/**
 * Clean up stored recipes using the same helpers as import/save (src/utils/*):
 *   instructions (step numbers, bold lead-in canonical form `*Lead:* body`), title " Recipe" suffix,
 *   source URL tracking params, tags (lowercase/trim/dedupe), leading `*Description*` header line.
 * Also prints a REPORT-ONLY list of descriptions that seem to contain instruction text (never changed).
 *   npm run normalize:instructions              (dry-run, default; prints diffs)
 *   npm run normalize:instructions -- --apply   (writes changes)
 * NODE_ENV=test or DB_NAME=recipeapp_test targets the test DB.
 */
import { Client } from 'pg'
import { pgConfig } from './db-config'
import { stripStepMarker } from '../src/utils/instructionNormalizer'
import { cleanTitle, cleanSourceUrl, cleanDescription, findInstructionLeak } from '../src/utils/recipeCleanup'
import { TagHelper } from '../src/utils/tagHelper'

const CATEGORIES = ['instructions', 'title', 'sourceUrl', 'tags', 'description'] as const
type Category = (typeof CATEGORIES)[number]

async function main() {
  const apply = process.argv.includes('--apply')
  const quiet = process.argv.includes('--quiet')
  const client = new Client(pgConfig())
  await client.connect()
  console.log(`${apply ? 'APPLY' : 'DRY-RUN'} on database ${pgConfig().database}`)
  const counts: Record<Category, number> = { instructions: 0, title: 0, sourceUrl: 0, tags: 0, description: 0 }
  let scanned = 0, recipesChanged = 0
  const leaks: string[] = []
  try {
    const { rows } = await client.query('SELECT id, name, description, instructions, source_url, tags FROM recipes ORDER BY id')
    for (const row of rows) {
      scanned++
      const set: Record<string, unknown> = {}
      const log = (cat: Category, before: string, after: string) => {
        counts[cat]++
        if (!quiet) console.log(`[${cat}] [${row.id}] ${row.name}\n  - ${before}\n  + ${after}`)
      }

      let steps: unknown
      try { steps = JSON.parse(row.instructions) } catch { steps = null }
      if (Array.isArray(steps)) {
        let changed = 0
        const next = steps.map((s: unknown) => {
          if (typeof s !== 'string') return s
          const n = stripStepMarker(s)
          if (n === s.trim()) return s
          changed++
          log('instructions', s.slice(0, 110), n.slice(0, 110))
          return n
        })
        if (changed) set.instructions = JSON.stringify(next)
      }

      const name = cleanTitle(row.name)
      if (name !== row.name) { log('title', row.name, name); set.name = name }

      if (row.source_url) {
        const url = cleanSourceUrl(row.source_url)
        if (url !== row.source_url) { log('sourceUrl', row.source_url, url); set.source_url = url }
      }

      if (row.tags) {
        let tags: unknown
        try { tags = JSON.parse(row.tags) } catch { tags = null }
        if (Array.isArray(tags)) {
          const next = TagHelper.normalizeTags(tags as string[])
          if (JSON.stringify(next) !== JSON.stringify(tags)) {
            log('tags', JSON.stringify(tags), JSON.stringify(next))
            set.tags = JSON.stringify(next)
          }
        }
      }

      const description = cleanDescription(row.description)
      if (description !== row.description) {
        log('description', JSON.stringify(row.description.slice(0, 90)), JSON.stringify(description.slice(0, 90)))
        set.description = description
      }
      const leak = findInstructionLeak(description)
      if (leak) leaks.push(`[${row.id}] ${row.name}\n  ? ${leak}`)

      const cols = Object.keys(set)
      if (!cols.length) continue
      recipesChanged++
      if (apply) {
        const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ')
        await client.query(`UPDATE recipes SET ${sets} WHERE id = $${cols.length + 1}`, [...Object.values(set), row.id])
      }
    }
    console.log(`\n=== REPORT-ONLY: descriptions that may contain instruction text (${leaks.length}), not changed ===`)
    leaks.forEach((l) => console.log(l))
    console.log(`\nscanned=${scanned} recipesChanged=${recipesChanged} ` +
      CATEGORIES.map((c) => `${c}=${counts[c]}`).join(' ') + `${apply ? '' : ' (dry-run, nothing written)'}`)
  } finally {
    await client.end()
  }
}

main().catch(e => { console.error(e); process.exit(1) })
