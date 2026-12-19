import { recipeModel } from '../models/recipeModel'
import { PostgreSQLDatabase } from '../models/database-pg'

const NOTES = JSON.stringify({ v: 2, keyTips: ['x'], generatedAt: '2026-01-01T00:00:00.000Z' })

async function make(withNotes: boolean) {
  const r = await recipeModel.create({
    name: 'Reimport ' + Math.random().toString(36).slice(2),
    description: 'old', ingredients: ['1 cup flour'], instructions: ['mix'],
    sourceUrl: 'https://example.com/r', language: 'en', originalScrapedData: '{"v":1}', userId: OWNER
  } as any)
  if (withNotes) return recipeModel.updateAiEnhancedNotes(r.id, NOTES, asOwner)
  return r
}

const OWNER = 'reimport-owner'
const asOwner = { userId: OWNER }

describe('re-import provenance + stale chef notes', () => {
  beforeAll(async () => {
    await PostgreSQLDatabase.getInstance().run(
      `INSERT INTO users (id, email, password_hash, display_name, google_id, username)
       VALUES ($1, 'reimport-owner@example.com', 'x', 'Reimport Owner', 'reimport-owner-g', 'reimport-owner')
       ON CONFLICT (id) DO NOTHING`, [OWNER])
  })

  afterEach(async () => {
    await PostgreSQLDatabase.getInstance().run("DELETE FROM recipes WHERE name LIKE 'Reimport %'")
  })

  it('update stores provenance fields only when present', async () => {
    const r = await make(false)
    const u = await recipeModel.update(r.id, {
      description: 'new', originalScrapedData: '{"v":2}', importAdditionalContext: 'ctx', originalTextInput: 'txt'
    }, asOwner)
    expect(u).toMatchObject({ originalScrapedData: '{"v":2}', importAdditionalContext: 'ctx', originalTextInput: 'txt' })
    const u2 = await recipeModel.update(r.id, { name: r.name + ' b' }, asOwner)
    expect(u2.originalScrapedData).toBe('{"v":2}')
    expect(u2.importAdditionalContext).toBe('ctx')
  })

  it('marks notes stale when a re-import is saved and notes exist; enhance clears it', async () => {
    const r = await make(true)
    expect(r.aiNotesStale).toBe(false)
    const u = await recipeModel.update(r.id, { originalScrapedData: '{"v":2}' }, asOwner)
    expect(u.aiNotesStale).toBe(true)
    const cleared = await recipeModel.updateAiEnhancedNotes(r.id, NOTES, asOwner)
    expect(cleared.aiNotesStale).toBe(false)
  })

  it('does not mark stale on a normal edit or when there are no notes', async () => {
    const withNotes = await make(true)
    expect((await recipeModel.update(withNotes.id, { description: 'edited' })).aiNotesStale).toBe(false)
    const noNotes = await make(false)
    expect((await recipeModel.update(noNotes.id, { originalScrapedData: '{"v":2}' })).aiNotesStale).toBe(false)
  })
})
