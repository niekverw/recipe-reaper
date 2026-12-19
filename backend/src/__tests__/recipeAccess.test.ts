// @ts-nocheck
import request from 'supertest'
import express from 'express'
import { recipeRoutes } from '../routes/recipes'
import { recipeModel } from '../models/recipeModel'
import { authorizationService } from '../services/authorizationService'
import { PostgreSQLDatabase } from '../models/database-pg'

// Test-only auth: the acting user comes from the x-user header (no header = anonymous)
const USERS = {
  owner: { id: 'ra-owner', householdId: 'ra-house' },
  mate: { id: 'ra-mate', householdId: 'ra-house' },
  stranger: { id: 'ra-stranger', householdId: 'ra-other' },
  loner: { id: 'ra-loner' },
  // was in ra-house when the recipe was written, has since left
  former: { id: 'ra-former' }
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

async function makeRecipe(over: any = {}) {
  return recipeModel.create({
    name: 'Access ' + Math.random().toString(36).slice(2),
    description: 'desc',
    ingredients: ['1 cup flour'],
    instructions: ['mix'],
    language: 'en',
    visibility: 'household',
    userId: 'ra-owner',
    householdId: 'ra-house',
    ...over
  })
}

const get = (id: string, user?: string, query = '') => {
  const req = request(app).get(`/api/recipes/${id}${query}`)
  return user ? req.set('x-user', user) : req
}
const copy = (id: string, user: string, body = {}) =>
  request(app).post(`/api/recipes/${id}/copy`).set('x-user', user).send(body)

describe('recipe access (canViewRecipe / getRecipeById / copy)', () => {
  beforeAll(async () => {
    for (const h of ['ra-house', 'ra-other']) {
      await db().run(`INSERT INTO households (id, name, invite_code, created_by)
        VALUES ($1, $1, $1 || '-code', 'test-user-id') ON CONFLICT (id) DO NOTHING`, [h])
    }
    for (const id of ['ra-owner', 'ra-mate', 'ra-stranger', 'ra-loner', 'ra-former']) {
      await db().run(
        `INSERT INTO users (id, email, password_hash, display_name, google_id, username)
         VALUES ($1, $1 || '@example.com', 'x', $1, $1, $1) ON CONFLICT (id) DO NOTHING`, [id])
    }
    await db().run(`UPDATE users SET household_id = 'ra-house' WHERE id IN ('ra-owner','ra-mate')`)
    await db().run(`UPDATE users SET household_id = 'ra-other' WHERE id = 'ra-stranger'`)
  })

  afterAll(async () => {
    await db().run(`DELETE FROM recipes WHERE user_id LIKE 'ra-%'`)
    await db().run(`UPDATE users SET household_id = NULL WHERE id LIKE 'ra-%'`)
    await db().run(`DELETE FROM households WHERE id IN ('ra-house','ra-other')`)
    await db().run(`DELETE FROM users WHERE id LIKE 'ra-%'`)
  })

  describe('matrix', () => {
    it.each([
      // viewer, private, public
      ['anonymous', undefined, 404, 200],
      ['stranger', 'stranger', 404, 200],
      ['user without household', 'loner', 404, 200],
      ['household member', 'mate', 200, 200],
      ['owner', 'owner', 200, 200]
    ])('%s', async (_name, viewer, privateStatus, publicStatus) => {
      const priv = await makeRecipe()
      const pub = await makeRecipe({ visibility: 'public', householdId: undefined })
      await get(priv.id, viewer).expect(privateStatus)
      await get(pub.id, viewer).expect(publicStatus)
    })

    it('returns 404 (not 403) with no body detail that confirms the recipe exists', async () => {
      const priv = await makeRecipe()
      const missing = await get('00000000-0000-0000-0000-000000000000', 'stranger').expect(404)
      const hidden = await get(priv.id, 'stranger').expect(404)
      expect(hidden.body).toEqual(missing.body)
    })
  })

  describe('household resolved through the owner', () => {
    it('recipe with household_id null is visible to the owner\'s household members only', async () => {
      const r = await makeRecipe({ householdId: undefined })
      const row = await db().get('SELECT household_id FROM recipes WHERE id = $1', [r.id])
      expect(row.household_id).toBeNull()
      await get(r.id, 'mate').expect(200)
      await get(r.id, 'owner').expect(200)
      await get(r.id, 'stranger').expect(404)
      await get(r.id).expect(404)
    })

    it('a former household member loses access via a stale recipes.household_id', async () => {
      // household_id points at ra-house, but the owner is no longer in it
      const r = await makeRecipe({ userId: 'ra-former', householdId: 'ra-house' })
      await get(r.id, 'mate').expect(404)
      await get(r.id, 'former').expect(200)
    })

    it('canViewRecipe works for anonymous and for the unit-level inputs', async () => {
      const r = await makeRecipe()
      const access = await recipeModel.getAccessInfo(r.id)
      expect(await authorizationService.canViewRecipe(undefined, access)).toBe(false)
      expect(await authorizationService.canViewRecipe(USERS.mate as any, access)).toBe(true)
      expect(await authorizationService.canViewRecipe(USERS.stranger as any, access)).toBe(false)
      expect(await authorizationService.canViewRecipe(undefined, { ...access, visibility: 'public' })).toBe(true)
    })
  })

  describe('share token', () => {
    it('valid token grants access to anonymous and strangers; invalid or missing does not', async () => {
      const r = await makeRecipe()
      const { shareToken } = await recipeModel.getAccessInfo(r.id)
      await get(r.id, undefined, `?s=${shareToken}`).expect(200)
      await get(r.id, 'stranger', `?s=${shareToken}`).expect(200)
      await get(r.id, undefined, '?s=').expect(404)
      await get(r.id, undefined, `?s=${shareToken.replace(/./, c => (c === 'a' ? 'b' : 'a'))}`).expect(404)
      await get(r.id, 'stranger').expect(404)
    })

    it('a token does not open a different recipe', async () => {
      const a = await makeRecipe()
      const b = await makeRecipe()
      const { shareToken } = await recipeModel.getAccessInfo(a.id)
      await get(b.id, undefined, `?s=${shareToken}`).expect(404)
    })
  })

  describe('copy', () => {
    it('private recipe: denied for strangers, allowed for household members', async () => {
      const r = await makeRecipe()
      await copy(r.id, 'stranger').expect(403)
      await copy(r.id, 'loner').expect(403)
      await copy(r.id, 'mate').expect(201)
    })

    it('public recipe: any signed-in user can copy', async () => {
      const r = await makeRecipe({ visibility: 'public', householdId: undefined })
      await copy(r.id, 'stranger').expect(201)
    })

    it('anonymous copy is rejected', async () => {
      const r = await makeRecipe({ visibility: 'public', householdId: undefined })
      await request(app).post(`/api/recipes/${r.id}/copy`).send({}).expect(401)
    })

    it('valid share token allows copy, invalid does not', async () => {
      const r = await makeRecipe()
      const { shareToken } = await recipeModel.getAccessInfo(r.id)
      await copy(r.id, 'stranger', { shareToken: 'bad' }).expect(403)
      await copy(r.id, 'stranger', { shareToken }).expect(201)
    })
  })
})
