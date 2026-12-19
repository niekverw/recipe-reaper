import { recipeModel } from '../models/recipeModel'
import { PostgreSQLDatabase } from '../models/database-pg'

describe('recipeModel.findPage (paged/filtered list)', () => {
  const ME = 'list-user-me'
  const OTHER = 'list-user-other'

  const make = (name: string, extra: any = {}) =>
    recipeModel.create({
      name,
      description: `${name} description`,
      ingredients: ['1 cup flour'],
      instructions: ['mix'],
      visibility: 'public',
      ...extra
    })

  beforeEach(async () => {
    const db = PostgreSQLDatabase.getInstance()
    await db.run('DELETE FROM recipes')
    for (const [id, email] of [[ME, 'me-list@example.com'], [OTHER, 'other-list@example.com']]) {
      await db.run(
        `INSERT INTO users (id, email, password_hash, display_name, google_id, username)
         VALUES ($1, $2, 'dummy', $1, $1, $1) ON CONFLICT (id) DO NOTHING`,
        [id, email]
      )
    }
    await make('Alpha', { tags: ['Italian'], userId: ME, servings: 4, prepTimeMinutes: 30 })
    await make('Bravo', { tags: ['Mexican'], userId: OTHER, servings: 2, prepTimeMinutes: 10 })
    await make('Charlie', { tags: ['Vegan', 'Italian'], userId: ME, servings: 8, prepTimeMinutes: 20 })
    await make('Delta', { tags: [], userId: OTHER, servings: 6, prepTimeMinutes: 5 })
  })

  it('summary mode omits heavy fields but keeps tile fields and canEdit', async () => {
    const { recipes } = await recipeModel.findPage({ userId: ME, scope: 'all' }, true)
    expect(recipes.length).toBe(4)
    const r: any = recipes.find(x => x.name === 'Alpha')
    expect(r.ingredients).toBeUndefined()
    expect(r.instructions).toBeUndefined()
    expect(r.originalScrapedData).toBeUndefined()
    expect(r.originalTextInput).toBeUndefined()
    expect(r.aiEnhancedNotes).toBeUndefined()
    expect(r.tags).toEqual(['italian'])
    expect(r.canEdit).toBe(true)
    expect((recipes.find(x => x.name === 'Bravo') as any).canEdit).toBe(false)
  })

  it('full mode still returns ingredients and instructions', async () => {
    const { recipes } = await recipeModel.findPage({ userId: ME, scope: 'all' })
    expect(recipes[0].ingredients).toBeDefined()
    expect(recipes[0].instructions).toBeDefined()
  })

  it('total ignores limit/offset', async () => {
    const page = await recipeModel.findPage({ userId: ME, scope: 'all', limit: 2, offset: 1, sortBy: 'name' })
    expect(page.recipes.map(r => r.name)).toEqual(['Bravo', 'Charlie'])
    expect(page.total).toBe(4)
  })

  it('tags filter uses OR semantics and total reflects it', async () => {
    const res = await recipeModel.findPage({ userId: ME, scope: 'all', tags: ['Mexican', 'Vegan'], sortBy: 'name' })
    expect(res.recipes.map(r => r.name)).toEqual(['Bravo', 'Charlie'])
    expect(res.total).toBe(2)
  })

  it('mine filter returns only the current user\'s recipes', async () => {
    const res = await recipeModel.findPage({ userId: ME, scope: 'all', mine: true, sortBy: 'name' })
    expect(res.recipes.map(r => r.name)).toEqual(['Alpha', 'Charlie'])
    expect(res.total).toBe(2)
  })

  it('search is parameterized (SQL metacharacters are inert)', async () => {
    const res = await recipeModel.findPage({ userId: ME, scope: 'all', search: "'; DROP TABLE recipes; --" })
    expect(res.total).toBe(0)
    expect((await recipeModel.findPage({ userId: ME, scope: 'all' })).total).toBe(4)
  })

  it('sort is whitelisted; unknown values fall back to recent', async () => {
    const byServings = await recipeModel.findPage({ userId: ME, scope: 'all', sortBy: 'servings' })
    expect(byServings.recipes.map(r => r.servings)).toEqual([2, 4, 6, 8])
    const byTime = await recipeModel.findPage({ userId: ME, scope: 'all', sortBy: 'time' })
    expect(byTime.recipes.map(r => r.name)).toEqual(['Delta', 'Bravo', 'Charlie', 'Alpha'])
    await expect(
      recipeModel.findPage({ userId: ME, scope: 'all', sortBy: 'name; DROP TABLE recipes' as any })
    ).resolves.toBeDefined()
    await expect(
      recipeModel.findPage({ userId: ME, scope: 'all', sortBy: 'constructor' as any })
    ).resolves.toBeDefined()
  })

  it('clamps limit to 1..100', async () => {
    const res = await recipeModel.findPage({ userId: ME, scope: 'all', limit: 0.5 })
    expect(res.recipes.length).toBe(1)
  })
})

describe('recipeModel._buildWhere hardening', () => {
  it('unknown scope fails closed to public only', () => {
    const { where } = recipeModel._buildWhere({ userId: 'u1', scope: 'bogus' as any })
    expect(where).toContain("visibility = 'public'")
    expect(where).not.toContain('user_id =')
  })

  it('escapes LIKE wildcards in search', () => {
    const { where, params } = recipeModel._buildWhere({ userId: 'u1', scope: 'all', search: '100%_a\\b' })
    expect(where).toContain("ESCAPE '\\'")
    expect(params).toContain('%100\\%\\_a\\\\b%')
  })
})
