/**
 * Move orphaned files out of the uploads dir, or generate missing webp variants.
 *   npm run uploads:cleanup [-- --apply] [--uploads-dir <dir>] [--min-age-days 7]
 *   npm run uploads:cleanup -- --webp [--apply]
 * Dry-run by default. Never deletes: orphans are moved to <uploads>/../uploads-trash-YYYYMMDD/ with a manifest.
 * UPLOADS_DIR env also sets the uploads dir. NODE_ENV=test targets recipeapp_test.
 * "Referenced" = any UUID appearing in any text/varchar/json column of any public table.
 */
import fs from 'fs'
import path from 'path'
import { Client } from 'pg'
import sharp from 'sharp'
import { pgConfig } from './db-config'

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
// Mirrors imageService.storeImage settings
const WEBP = { small: { width: 400, quality: 75 }, medium: { width: 800, quality: 80 }, large: { width: 1200, quality: 80 } } as const

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const apply = process.argv.includes('--apply')
const uploadsDir = path.resolve(arg('--uploads-dir') || process.env.UPLOADS_DIR || path.join(process.cwd(), 'data', 'uploads'))
const minAgeDays = parseFloat(arg('--min-age-days') || '7')
const mb = (n: number) => (n / 1024 / 1024).toFixed(1)

async function referencedUuids(client: Client): Promise<Set<string>> {
  const { rows: cols } = await client.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema='public' AND data_type IN ('text','character varying','json','jsonb','ARRAY')
       AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE')`)
  const refs = new Set<string>()
  for (const { table_name: t, column_name: c } of cols) {
    const { rows } = await client.query(
      `SELECT DISTINCT lower(m[1]) AS u FROM "${t}", regexp_matches("${c}"::text, '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})', 'g') AS m`)
    for (const r of rows) refs.add(r.u)
  }
  return refs
}

async function cleanup(client: Client) {
  const refs = await referencedUuids(client)
  const cutoff = Date.now() - minAgeDays * 86400_000
  const orphans: { name: string; size: number }[] = []
  let kept = 0, young = 0, unrecognized = 0
  const legacyKept: string[] = []
  for (const ent of fs.readdirSync(uploadsDir, { withFileTypes: true })) {
    if (!ent.isFile()) continue
    const m = ent.name.match(/^([^_.]+)[_.]/)
    if (!m || !UUID_RE.test(m[1]) || m[1].length !== 36) { unrecognized++; continue }
    const st = fs.statSync(path.join(uploadsDir, ent.name))
    const legacy = /\.(heic|jpeg)$|_large\./i.test(ent.name)
    if (refs.has(m[1].toLowerCase())) { kept++; if (legacy) legacyKept.push(ent.name); continue }
    if (st.mtimeMs > cutoff) { young++; continue }
    orphans.push({ name: ent.name, size: st.size })
  }
  const total = orphans.reduce((s, o) => s + o.size, 0)
  const legacyOrphans = orphans.filter(o => /\.(heic|jpeg)$|_large\./i.test(o.name)).length
  console.log(`${apply ? '' : '[dry-run] '}uploads=${uploadsDir} referencedUuids=${refs.size}`)
  console.log(`kept=${kept} (legacy-format kept because referenced: ${legacyKept.length}) tooYoung=${young} unrecognized=${unrecognized}`)
  console.log(`orphans=${orphans.length} (${mb(total)} MB, of which legacy heic/_large/jpeg: ${legacyOrphans})`)

  // read-only integrity check: files referenced by recipes must exist
  const { rows } = await client.query(`SELECT id, image, image_sizes FROM recipes WHERE image LIKE '/uploads/%'`)
  let missing = 0
  for (const r of rows) {
    const urls = [r.image]
    if (r.image_sizes) for (const s of Object.values(JSON.parse(r.image_sizes)) as any[]) urls.push(s.url, s.webp)
    for (const u of urls) if (u && !fs.existsSync(path.join(uploadsDir, path.basename(u)))) { missing++; console.warn(`missing: ${r.id} ${u}`) }
  }
  console.log(`referenced-but-missing files: ${missing}`)
  if (!apply || orphans.length === 0) return

  const d = new Date()
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  const trash = path.join(path.dirname(uploadsDir), `uploads-trash-${stamp}`)
  fs.mkdirSync(trash, { recursive: true })
  let moved = 0, movedBytes = 0
  const lines: string[] = []
  for (const o of orphans) {
    const dest = path.join(trash, o.name)
    if (fs.existsSync(dest)) { console.warn(`skip (exists in trash): ${o.name}`); continue }
    fs.renameSync(path.join(uploadsDir, o.name), dest)
    moved++; movedBytes += o.size
    lines.push(`${o.size}\t${o.name}`)
  }
  fs.appendFileSync(path.join(trash, 'manifest.txt'), `# ${new Date().toISOString()} moved=${moved} bytes=${movedBytes}\n# size\tname\n${lines.join('\n')}\n`)
  console.log(`moved ${moved} files (${mb(movedBytes)} MB) to ${trash}`)
}

async function webp(client: Client) {
  const { rows } = await client.query(`SELECT id, image_sizes FROM recipes WHERE image_sizes IS NOT NULL`)
  let todo = 0, done = 0
  for (const r of rows) {
    const sizes = JSON.parse(r.image_sizes)
    const need = (Object.keys(WEBP) as (keyof typeof WEBP)[]).filter(k => sizes[k]?.url && !sizes[k].webp)
    if (need.length === 0) continue
    todo++
    console.log(`${apply ? '' : '[dry-run] '}recipe ${r.id}: webp for ${need.join(',')}`)
    if (!apply) continue
    for (const k of need) {
      const src = path.join(uploadsDir, path.basename(sizes[k].url))
      if (!fs.existsSync(src)) { console.warn(`  missing source ${src}`); continue }
      const outName = path.basename(sizes[k].url).replace(/\.[^.]+$/, '.webp')
      const buf = await sharp(src).rotate()
        .resize(WEBP[k].width, WEBP[k].width, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP[k].quality, effort: 4 }).toBuffer()
      fs.writeFileSync(path.join(uploadsDir, outName), buf)
      sizes[k].webp = `/uploads/${outName}`
    }
    await client.query('UPDATE recipes SET image_sizes = $1 WHERE id = $2', [JSON.stringify(sizes), r.id])
    done++
  }
  console.log(`${apply ? '' : '[dry-run] '}recipes needing webp=${todo} updated=${done}`)
}

async function main() {
  const client = new Client(pgConfig())
  await client.connect()
  try {
    if (process.argv.includes('--webp')) await webp(client)
    else await cleanup(client)
  } finally { await client.end() }
}
main().catch(e => { console.error(e); process.exit(1) })
