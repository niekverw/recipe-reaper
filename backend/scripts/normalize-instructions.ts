/**
 * Strip leading step markers ("1.", "Step 1:", "•" ...) from stored recipe instructions.
 *   npm run normalize:instructions              (dry-run, default; prints diffs)
 *   npm run normalize:instructions -- --apply   (writes changes)
 * NODE_ENV=test or DB_NAME=recipeapp_test targets the test DB.
 */
import { Client } from 'pg'
import { pgConfig } from './db-config'
import { stripStepMarker } from '../src/utils/instructionNormalizer'

async function main() {
  const apply = process.argv.includes('--apply')
  const quiet = process.argv.includes('--quiet')
  const client = new Client(pgConfig())
  await client.connect()
  console.log(`${apply ? 'APPLY' : 'DRY-RUN'} on database ${pgConfig().database}`)
  let scanned = 0, recipesChanged = 0, stepsChanged = 0
  try {
    const { rows } = await client.query('SELECT id, name, instructions FROM recipes ORDER BY id')
    for (const row of rows) {
      scanned++
      const steps: unknown = JSON.parse(row.instructions)
      if (!Array.isArray(steps)) continue
      let changed = 0
      const next = steps.map((s: unknown) => {
        if (typeof s !== 'string') return s
        const n = stripStepMarker(s)
        if (n !== s.trim()) {
          changed++
          if (!quiet) console.log(`[${row.id}] ${row.name}\n  - ${s.slice(0, 90)}\n  + ${n.slice(0, 90)}`)
          return n
        }
        return s
      })
      if (!changed) continue
      recipesChanged++
      stepsChanged += changed
      if (apply) await client.query('UPDATE recipes SET instructions = $1 WHERE id = $2', [JSON.stringify(next), row.id])
    }
    console.log(`scanned=${scanned} recipesChanged=${recipesChanged} stepsChanged=${stepsChanged}${apply ? '' : ' (dry-run, nothing written)'}`)
  } finally {
    await client.end()
  }
}

main().catch(e => { console.error(e); process.exit(1) })
