// @ts-nocheck
import request from 'supertest'
import express from 'express'
import { recipeRoutes } from '../routes/recipes'
import { recipeModel } from '../models/recipeModel'
import { PostgreSQLDatabase } from '../models/database-pg'

// Test-only auth: the acting user comes from the x-user header (no header = anonymous)
const USERS = {
  owner: { id: 'sl-owner', householdId: 'sl-house' },
  mate: { id: 'sl-mate', householdId: 'sl-house' },
  stranger: { id: 'sl-stranger' }
}
const app = express()
app.use(express.json())
app.use((req: any, _res, next) => {
  const u = USERS[req.header('x-user') as string]
  if (u) req.user = u
  next()
})
app.use('/api/recipes', recipeRoutes)
app.use((error: any, _req: any, res: any, _next: any) => {
  res.status(error.statusCode || error.status || 500).json({ error: { message: error.message } })
})

const db = () => PostgreSQLDatabase.getInstance()
const created: string[] = []

async function makeRecipe(over: any = {}) {
  const r = await recipeModel.create({
    name: 'Share Link ' + Math.random().toString(36).slice(2),
    description: 'desc',
    ingredients: ['1 cup flour'],
    instructions: ['mix'],
    language: 'en',
    isPublic: false,
    userId: 'sl-owner',
    householdId: 'sl-house',
    ...over
  })
  created.push(r.id)
  return r
}

const get = (id: string, user?: string, query = '') => {
  const req = request(app).get(`/api/recipes/${id}${query}`)
  return user ? req.set('x-user', user) : req
}

describe('recipe visibility and share links', () => {
  beforeAll(async () => {
    await db().run(`INSERT INTO households (id, name, invite_code, created_by)
      VALUES ('sl-house', 'sl', 'sl-code', 'test-user-id') ON CONFLICT (id) DO NOTHING`)
    for (const id of ['sl-owner', 'sl-mate', 'sl-stranger']) {
      await db().run(
        `INSERT INTO users (id, email, password_hash, display_name, google_id)
         VALUES ($1, $1 || '@example.com', 'x', $1, $1) ON CONFLICT (id) DO NOTHING`, [id])
    }
    await db().run(`UPDATE users SET household_id = 'sl-house' WHERE id IN ('sl-owner','sl-mate')`)
  })

  afterAll(async () => {
    await db().run('DELETE FROM recipes WHERE id = ANY($1)', [created])
    await db().run(`DELETE FROM recipes WHERE user_id IN ('sl-owner','sl-mate','sl-stranger')`)
    await db().run(`UPDATE users SET household_id = NULL WHERE id IN ('sl-owner','sl-mate')`)
    await db().run(`DELETE FROM households WHERE id = 'sl-house'`)
    await db().run(`DELETE FROM users WHERE id IN ('sl-owner','sl-mate','sl-stranger')`)
  })

  it('new recipes get a share token and no legacy plain-link access', async () => {
    const r = await makeRecipe()
    const access = await recipeModel.getAccessInfo(r.id)
    expect(access.shareToken).toMatch(/^[0-9a-f]{32}$/)
    expect(access.legacyLinkAccess).toBe(false)
  })

  it('private recipe: visible to owner and household, 404 for strangers and anonymous', async () => {
    const r = await makeRecipe()
    const own = await get(r.id, 'owner').expect(200)
    expect(own.body.recipe.shareToken).toMatch(/^[0-9a-f]{32}$/)
    await get(r.id, 'mate').expect(200)
    await get(r.id, 'stranger').expect(404)
    await get(r.id).expect(404)
  })

  it('private recipe with the share token is visible to anyone, without exposing the token', async () => {
    const r = await makeRecipe()
    const { shareToken } = await recipeModel.getAccessInfo(r.id)
    const anon = await get(r.id, undefined, `?s=${shareToken}`).expect(200)
    expect(anon.body.recipe.name).toBe(r.name)
    expect(anon.body.recipe.shareToken).toBeUndefined()
    const stranger = await get(r.id, 'stranger', `?s=${shareToken}`).expect(200)
    expect(stranger.body.recipe.shareToken).toBeUndefined()
    expect(stranger.body.recipe.canEdit).toBe(false)
  })

  it('a wrong or malformed share token is rejected', async () => {
    const r = await makeRecipe()
    await get(r.id, undefined, '?s=0123456789abcdef0123456789abcdef').expect(404)
    await get(r.id, undefined, '?s=short').expect(404)
    await get(r.id, undefined, '?s=a&s=b').expect(404)
  })

  it('a share token of one recipe does not open another', async () => {
    const a = await makeRecipe()
    const b = await makeRecipe()
    const { shareToken } = await recipeModel.getAccessInfo(a.id)
    await get(b.id, 'stranger', `?s=${shareToken}`).expect(404)
  })

  it('public recipes are visible to everyone; the share token is only sent to editors', async () => {
    const r = await makeRecipe({ isPublic: true, householdId: undefined })
    const anon = await get(r.id).expect(200)
    expect(anon.body.recipe.shareToken).toBeUndefined()
    const stranger = await get(r.id, 'stranger').expect(200)
    expect(stranger.body.recipe.shareToken).toBeUndefined()
  })

  it('legacy recipes (from before share links) stay viewable by plain link', async () => {
    const r = await makeRecipe()
    await db().run('UPDATE recipes SET legacy_link_access = true WHERE id = $1', [r.id])
    await get(r.id).expect(200)
    await get(r.id, 'stranger').expect(200)
  })

  it('hides "copied from" when the viewer cannot see the original', async () => {
    const original = await makeRecipe()
    const copy = await makeRecipe({ copiedFrom: original.id })
    await db().run('UPDATE recipes SET is_public = true WHERE id = $1', [copy.id])

    const stranger = await get(copy.id, 'stranger').expect(200)
    expect(stranger.body.recipe.copiedFrom).toBeUndefined()
    expect(stranger.body.recipe.copiedFromName).toBeUndefined()

    const own = await get(copy.id, 'owner').expect(200)
    expect(own.body.recipe.copiedFrom).toBe(original.id)
    expect(own.body.recipe.copiedFromName).toBe(original.name)
  })

  it('copying a private recipe needs the share token', async () => {
    const r = await makeRecipe()
    const { shareToken } = await recipeModel.getAccessInfo(r.id)
    await request(app).post(`/api/recipes/${r.id}/copy`).set('x-user', 'stranger').send({}).expect(403)
    await request(app).post(`/api/recipes/${r.id}/copy`).set('x-user', 'stranger').send({ shareToken: 'nope' }).expect(403)
    const res = await request(app).post(`/api/recipes/${r.id}/copy`).set('x-user', 'stranger').send({ shareToken }).expect(201)
    created.push(res.body.recipe.id)
    expect(res.body.recipe.userId).toBe('sl-stranger')
    expect(res.body.recipe.isPublic).toBe(false)
  })

  it('a copy gets its own share token', async () => {
    const r = await makeRecipe()
    const res = await request(app).post(`/api/recipes/${r.id}/copy`).set('x-user', 'owner').send({}).expect(201)
    created.push(res.body.recipe.id)
    const [a, b] = await Promise.all([recipeModel.getAccessInfo(r.id), recipeModel.getAccessInfo(res.body.recipe.id)])
    expect(b.shareToken).toMatch(/^[0-9a-f]{32}$/)
    expect(b.shareToken).not.toBe(a.shareToken)
  })
})
