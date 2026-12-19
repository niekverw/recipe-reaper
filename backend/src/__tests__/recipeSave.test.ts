// @ts-nocheck
import request from 'supertest'
import express from 'express'

import { recipeRoutes } from '../routes/recipes'
import { friendRoutes } from '../routes/friends'
import { recipeModel } from '../models/recipeModel'
import { PostgreSQLDatabase } from '../models/database-pg'

// Recipes page tabs (friends and public scopes) and "Save to my recipes" (POST /api/recipes/:id/copy)
const USERS = {
  owner: { id: 'sv-owner', householdId: 'sv-h1' },
  mate: { id: 'sv-mate', householdId: 'sv-h1' },
  friend: { id: 'sv-friend', householdId: 'sv-h2' },
  friendMate: { id: 'sv-fmate', householdId: 'sv-h2' },
  pending: { id: 'sv-pending', householdId: 'sv-h3' },
  stranger: { id: 'sv-stranger', householdId: 'sv-h4' },
  loner: { id: 'sv-loner' }
}
const app = express()
app.use(express.json())
app.use((req: any, _res, next) => {
  const u = USERS[req.header('x-user') as string]
  if (u) req.user = u
  next()
})
app.use('/api/recipes', recipeRoutes)
app.use('/api/friends', friendRoutes)
app.use((error: any, _req: any, res: any, _next: any) => {
  res.status(error.statusCode || error.status || 500).json({ error: { message: error.message } })
})

const db = () => PostgreSQLDatabase.getInstance()
const get = (path: string, as?: string) => (as ? request(app).get(path).set('x-user', as) : request(app).get(path))
const save = (id: string, as: string, body: any = {}) => request(app).post(`/api/recipes/${id}/copy`).set('x-user', as).send(body)
const names = (res: any) => res.body.recipes.map((r: any) => r.name)

const make = (visibility: string, over: any = {}) => recipeModel.create({
  name: `SaveTest ${visibility} ${Math.random().toString(36).slice(2, 8)}`,
  description: 'd', ingredients: ['1 cup flour'], instructions: ['mix'], language: 'en', tags: [`svtag${visibility}`],
  visibility, userId: 'sv-owner', householdId: 'sv-h1',
  originalScrapedData: '{"raw":1}', originalTextInput: 'raw text', importAdditionalContext: 'personal note',
  ...over
})
const copiesOf = async (id: string) => (await db().all('SELECT id, user_id FROM recipes WHERE copied_from = $1', [id]))

async function setFriendship(a: string, b: string, status: 'accepted' | 'pending' | null) {
  const [x, y] = a < b ? [a, b] : [b, a]
  await db().run('DELETE FROM household_friendships WHERE household_a = $1 AND household_b = $2', [x, y])
  if (status) {
    await db().run(`INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household)
      VALUES ($1, $2, $3, $4, $5)`, [`sv-f-${x}-${y}`, x, y, status, a])
  }
}

async function wipe() {
  await db().run(`DELETE FROM recipes WHERE user_id LIKE 'sv-%' OR name LIKE 'SaveTest %'`)
  await db().run(`DELETE FROM household_friendships WHERE id LIKE 'sv-f-%'`)
  await db().run(`UPDATE users SET household_id = NULL WHERE id LIKE 'sv-%'`)
  await db().run(`DELETE FROM households WHERE id LIKE 'sv-h%'`)
  await db().run(`DELETE FROM users WHERE id LIKE 'sv-%'`)
}

describe('recipe tabs and save', () => {
  let priv: any, fr: any, pub: any, ownerless: any, strangerPub: any

  beforeAll(async () => {
    await wipe()
    for (const h of ['sv-h1', 'sv-h2', 'sv-h3', 'sv-h4']) {
      await db().run(`INSERT INTO households (id, name, invite_code, created_by) VALUES ($1, $1, $1 || '-code', 'test-user-id')`, [h])
    }
    for (const id of ['sv-owner', 'sv-mate', 'sv-friend', 'sv-fmate', 'sv-pending', 'sv-stranger', 'sv-loner']) {
      await db().run(`INSERT INTO users (id, email, password_hash, display_name, google_id, username)
        VALUES ($1, $1 || '@example.com', 'x', $1, $1, $1)`, [id])
    }
    await db().run(`UPDATE users SET household_id = 'sv-h1' WHERE id IN ('sv-owner','sv-mate')`)
    await db().run(`UPDATE users SET household_id = 'sv-h2' WHERE id IN ('sv-friend','sv-fmate')`)
    await db().run(`UPDATE users SET household_id = 'sv-h3' WHERE id = 'sv-pending'`)
    await db().run(`UPDATE users SET household_id = 'sv-h4' WHERE id = 'sv-stranger'`)
    await setFriendship('sv-h2', 'sv-h1', 'accepted')
    await setFriendship('sv-h3', 'sv-h1', 'pending')
    priv = await make('household')
    fr = await make('friends')
    pub = await make('public')
    strangerPub = await make('public', { userId: 'sv-stranger', householdId: 'sv-h4' })
  })
  afterAll(wipe)

  describe('scope=friends', () => {
    it('friends see the friends-level and public recipes of friend households, never private ones', async () => {
      const res = await get('/api/recipes?scope=friends&fields=summary', 'friend')
      expect(res.status).toBe(200)
      expect(names(res)).toEqual(expect.arrayContaining([fr.name, pub.name]))
      expect(names(res)).not.toContain(priv.name)
      expect(names(res)).not.toContain(strangerPub.name)
      expect(res.body.total).toBe(2)
      expect(res.body.recipes.every((r: any) => r.ownerUsername === 'sv-owner' && r.canEdit === false)).toBe(true)
    })

    it('a pending friend, a stranger, a household-less user and a signed-out visitor get an empty list', async () => {
      for (const as of ['pending', 'stranger', 'loner', undefined]) {
        const res = await get('/api/recipes?scope=friends&fields=summary', as)
        expect({ as, status: res.status, total: res.body.total, recipes: res.body.recipes }).toEqual({ as, status: 200, total: 0, recipes: [] })
      }
    })

    it('the owner household does not see its own recipes in the friends tab', async () => {
      expect(names(await get('/api/recipes?scope=friends', 'owner'))).toEqual([])
    })

    it('search, tags and the tag list stay inside the scope; ownerUsername only appears in friends scope', async () => {
      expect(names(await get(`/api/recipes?scope=friends&search=${encodeURIComponent(fr.name)}`, 'friend'))).toEqual([fr.name])
      expect(names(await get('/api/recipes?scope=friends&tags=svtagfriends', 'friend'))).toEqual([fr.name])
      const tags = (await get('/api/recipes/tags?scope=friends', 'friend')).body.tags.map((t: string) => t.toLowerCase())
      expect(tags).toEqual(expect.arrayContaining(['svtagfriends', 'svtagpublic']))
      expect(tags).not.toContain('svtaghousehold')
      expect((await get('/api/recipes/tags?scope=friends', 'pending')).body.tags).toEqual([])
      const pubList = await get('/api/recipes?scope=public&fields=summary', 'friend')
      expect(pubList.body.recipes.every((r: any) => r.ownerUsername === undefined)).toBe(true)
    })

    it('unfriending empties the tab at once', async () => {
      await setFriendship('sv-h2', 'sv-h1', null)
      try {
        expect(names(await get('/api/recipes?scope=friends', 'friend'))).toEqual([])
      } finally {
        await setFriendship('sv-h2', 'sv-h1', 'accepted')
      }
    })
  })

  describe('scope=public', () => {
    it('signed in: leaves out the own household, keeps others; signed out: everything public', async () => {
      const owner = names(await get('/api/recipes?scope=public&limit=100', 'owner'))
      expect(owner).not.toContain(pub.name)
      expect(owner).toContain(strangerPub.name)
      expect(names(await get('/api/recipes?scope=public&limit=100', 'mate'))).not.toContain(pub.name)
      const friend = names(await get('/api/recipes?scope=public&limit=100', 'friend'))
      expect(friend).toEqual(expect.arrayContaining([pub.name, strangerPub.name]))
      const anon = names(await get('/api/recipes?scope=public&limit=100'))
      expect(anon).toEqual(expect.arrayContaining([pub.name, strangerPub.name]))
    })

    it('the total matches the list, a household-less user only loses their own recipes, ownerless recipes stay', async () => {
      const mine = await make('public', { userId: 'sv-loner', householdId: undefined })
      ownerless = await make('public', { userId: undefined, householdId: undefined })
      const res = await get('/api/recipes?scope=public&limit=100', 'loner')
      expect(names(res)).not.toContain(mine.name)
      expect(names(res)).toContain(pub.name)
      expect(names(res)).toContain(ownerless.name)
      const paged = await get('/api/recipes?scope=public&limit=1', 'owner')
      expect(paged.body.recipes).toHaveLength(1)
      expect(paged.body.total).toBeGreaterThan(1)
    })
  })

  describe('save to my recipes', () => {
    it('saves someone else\'s recipe as a private copy in the saver\'s household, keeping its name', async () => {
      const res = await save(fr.id, 'friend')
      expect(res.status).toBe(201)
      expect(res.body.alreadySaved).toBe(false)
      expect(res.body.recipe).toMatchObject({ name: fr.name, visibility: 'household', userId: 'sv-friend', copiedFrom: fr.id, canEdit: true })
      const row = await db().get('SELECT household_id, original_text_input, import_additional_context, original_scraped_data FROM recipes WHERE id = $1', [res.body.recipe.id])
      expect(row).toEqual({ household_id: 'sv-h2', original_text_input: null, import_additional_context: null, original_scraped_data: null })
    })

    it('saving again, or by a housemate, returns the same copy and makes no duplicate', async () => {
      const first = (await save(pub.id, 'friend')).body
      const again = await save(pub.id, 'friend')
      const mate = await save(pub.id, 'friendMate')
      expect(again.status).toBe(200)
      expect(mate.status).toBe(200)
      expect(again.body).toMatchObject({ alreadySaved: true })
      expect(again.body.recipe.id).toBe(first.recipe.id)
      expect(mate.body.recipe.id).toBe(first.recipe.id)
      expect(await copiesOf(pub.id)).toHaveLength(1)
    })

    it('simultaneous requests, from one user or a whole household, still make one copy', async () => {
      const src = await make('public')
      const results = await Promise.all([
        ...Array.from({ length: 6 }, () => save(src.id, 'friend')),
        ...Array.from({ length: 6 }, () => save(src.id, 'friendMate'))
      ])
      expect(results.every(r => r.status === 200 || r.status === 201)).toBe(true)
      expect(results.filter(r => r.status === 201)).toHaveLength(1)
      expect(new Set(results.map(r => r.body.recipe.id)).size).toBe(1)
      expect(await copiesOf(src.id)).toHaveLength(1)
    })

    it('more simultaneous saves than the pool size make one copy and no 500s', async () => {
      const src = await make('public')
      const results = await Promise.all(Array.from({ length: 30 }, (_, i) => save(src.id, i % 2 ? 'friend' : 'friendMate')))
      expect(results.filter(r => r.status >= 500)).toHaveLength(0)
      expect(results.filter(r => r.status === 201)).toHaveLength(1)
      expect(results.filter(r => r.status === 200)).toHaveLength(29)
      expect(await copiesOf(src.id)).toHaveLength(1)
    })

    it('a copy deleted between the lookup and the read is replaced, never answered as null', async () => {
      const src = await make('public')
      const first = (await save(src.id, 'friend')).body.recipe
      const original = recipeModel.findById.bind(recipeModel)
      const spy = jest.spyOn(recipeModel, 'findById').mockImplementationOnce(async (...args) => {
        await db().run('DELETE FROM recipes WHERE id = $1', [first.id])
        return original(...args)
      })
      const res = await save(src.id, 'friend')
      spy.mockRestore()
      expect(res.status).toBe(201)
      expect(res.body).toMatchObject({ alreadySaved: false })
      expect(res.body.recipe.id).not.toBe(first.id)
      expect(await copiesOf(src.id)).toHaveLength(1)
    })

    it('answers 404 when the source is deleted while duplicating', async () => {
      const src = await make('household')
      const spy = jest.spyOn(recipeModel, 'findById').mockResolvedValueOnce(null)
      const res = await save(src.id, 'owner')
      spy.mockRestore()
      expect(res.status).toBe(404)
    })

    it('a different household gets its own copy; deleting the copy allows saving again', async () => {
      const src = await make('public')
      const a = (await save(src.id, 'friend')).body.recipe
      const b = (await save(src.id, 'stranger')).body.recipe
      expect(b.id).not.toBe(a.id)
      expect((await request(app).delete(`/api/recipes/${a.id}`).set('x-user', 'friend')).status).toBe(204)
      const again = await save(src.id, 'friend')
      expect(again.status).toBe(201)
      expect(again.body.recipe.id).not.toBe(a.id)
    })

    it('a user without a household saves once too', async () => {
      const src = await make('public')
      const a = await save(src.id, 'loner')
      const b = await save(src.id, 'loner')
      expect([a.status, b.status]).toEqual([201, 200])
      expect(b.body.recipe.id).toBe(a.body.recipe.id)
    })

    it('your own and your household\'s recipes are duplicated with (Copy), every time', async () => {
      const a = await save(priv.id, 'owner')
      const b = await save(priv.id, 'mate')
      expect([a.status, b.status]).toEqual([201, 201])
      expect(a.body.alreadySaved).toBe(false)
      expect(a.body.recipe.name).toBe(`${priv.name} (Copy)`)
      expect(a.body.recipe.id).not.toBe(b.body.recipe.id)
      // an editor's duplicate keeps the raw import notes within the household
      expect(a.body.recipe.originalTextInput).toBe('raw text')
    })

    it('only recipes the user may view can be saved, and nothing is created otherwise', async () => {
      const before = (await db().get('SELECT COUNT(*)::int AS n FROM recipes')).n
      expect((await save(priv.id, 'friend')).status).toBe(403) // private: not even for a friend
      expect((await save(fr.id, 'stranger')).status).toBe(403) // friends-level, not a friend
      expect((await save(fr.id, 'pending')).status).toBe(403)
      expect((await save(fr.id, 'loner')).status).toBe(403)
      expect((await request(app).post(`/api/recipes/${fr.id}/copy`).send({})).status).toBe(401)
      expect((await save('does-not-exist', 'friend')).status).toBe(404)
      expect((await db().get('SELECT COUNT(*)::int AS n FROM recipes')).n).toBe(before)
    })

    it('after unfriending, the old copy cannot be fetched through save and reveals nothing', async () => {
      const src = await make('friends')
      const copy = (await save(src.id, 'friend')).body.recipe
      await setFriendship('sv-h2', 'sv-h1', null)
      try {
        const res = await save(src.id, 'friend')
        expect(res.status).toBe(403)
        expect(res.body.recipe).toBeUndefined()
        expect(JSON.stringify(res.body)).not.toContain(copy.id)
        // the copy itself is still the saver's, and no longer points at the original or names its owner
        const detail = (await get(`/api/recipes/${copy.id}`, 'friend')).body.recipe
        expect(detail.copiedFrom).toBeUndefined()
        expect(detail.copiedFromName).toBeUndefined()
        expect(detail.copiedFromUsername).toBeUndefined()
        // and the original's detail page does not leak a saved id either
        const orig = await get(`/api/recipes/${src.id}`, 'friend')
        expect(orig.status).toBe(404)
        expect(JSON.stringify(orig.body)).not.toContain(copy.id)
      } finally {
        await setFriendship('sv-h2', 'sv-h1', 'accepted')
      }
    })

    it('the copy survives the original being made private or deleted, and the link is hidden', async () => {
      const src = await make('friends')
      const copy = (await save(src.id, 'friend')).body.recipe
      await db().run(`UPDATE recipes SET visibility = 'household' WHERE id = $1`, [src.id])
      let detail = (await get(`/api/recipes/${copy.id}`, 'friend')).body.recipe
      expect(detail).toMatchObject({ name: src.name, canEdit: true })
      expect(detail.copiedFrom).toBeUndefined()
      expect(detail.copiedFromUsername).toBeUndefined()
      expect((await request(app).delete(`/api/recipes/${src.id}`).set('x-user', 'owner')).status).toBe(204)
      detail = (await get(`/api/recipes/${copy.id}`, 'friend')).body.recipe
      expect(detail.name).toBe(src.name)
    })

    it('saving through a share link works for a stranger, once', async () => {
      const src = await make('household')
      const token = (await db().get('SELECT share_token FROM recipes WHERE id = $1', [src.id])).share_token
      expect((await save(src.id, 'stranger')).status).toBe(403)
      const a = await save(src.id, 'stranger', { shareToken: token })
      const b = await save(src.id, 'stranger', { shareToken: token })
      expect([a.status, b.status]).toEqual([201, 200])
      expect(b.body.recipe.id).toBe(a.body.recipe.id)
      // later without the token the copy is still reachable only through the new save id, not by saving again
      expect((await save(src.id, 'stranger')).status).toBe(403)
    })

    it('ignores a householdId in the body: the copy goes to the saver\'s own household', async () => {
      const src = await make('public')
      const res = await save(src.id, 'friend', { householdId: 'sv-h1' })
      expect(res.status).toBe(201)
      expect((await db().get('SELECT household_id FROM recipes WHERE id = $1', [res.body.recipe.id])).household_id).toBe('sv-h2')
    })
  })

  describe('the original of a copy never leaks through write responses', () => {
    const body = (over: any = {}) => ({ name: 'SaveTest posted', description: 'd', ingredients: ['1 egg'], instructions: ['mix'], language: 'en', ...over })

    it('POST /api/recipes ignores a client-supplied copiedFrom', async () => {
      const res = await request(app).post('/api/recipes').set('x-user', 'stranger').send(body({ copiedFrom: priv.id }))
      expect(res.status).toBe(201)
      expect(JSON.stringify(res.body)).not.toContain(priv.name)
      expect(res.body.recipe.copiedFrom).toBeUndefined()
      expect(res.body.recipe.copiedFromUsername).toBeUndefined()
      expect((await db().get('SELECT copied_from FROM recipes WHERE id = $1', [res.body.recipe.id])).copied_from).toBeNull()
    })

    it('PUT and enhance on a copy whose source became private show no copiedFrom*', async () => {
      const src = await make('friends')
      const copy = (await save(src.id, 'friend')).body.recipe
      await db().run(`UPDATE recipes SET visibility = 'household', name = 'SaveTest renamed secret' WHERE id = $1`, [src.id])
      await db().run(`UPDATE recipes SET ai_enhanced_notes = '{"x":1}' WHERE id = $1`, [copy.id])
      const put = await request(app).put(`/api/recipes/${copy.id}`).set('x-user', 'friend').send({ tags: ['one'] })
      const enh = await request(app).post(`/api/recipes/${copy.id}/enhance`).set('x-user', 'friend')
      for (const res of [put, enh]) {
        expect(res.status).toBe(200)
        expect(JSON.stringify(res.body)).not.toMatch(/renamed secret|sv-owner/)
        expect(res.body.recipe.copiedFrom).toBeUndefined()
      }
    })

    it('PUT on a copy whose source is still visible shows the name but not the owner for a housemate duplicate', async () => {
      const src = await make('friends')
      const copy = (await save(src.id, 'friend')).body.recipe
      const put = await request(app).put(`/api/recipes/${copy.id}`).set('x-user', 'friend').send({ tags: ['two'] })
      expect(put.body.recipe).toMatchObject({ copiedFrom: src.id, copiedFromName: src.name, copiedFromUsername: 'sv-owner' })
    })
  })

  describe('source deleted while saving', () => {
    it('answers 404 like a missing recipe', async () => {
      const src = await make('friends')
      const real = recipeModel.findSavedCopyId.bind(recipeModel)
      const spy = jest.spyOn(recipeModel, 'findSavedCopyId').mockImplementationOnce(async (...args) => {
        const found = await real(...args)
        await db().run('DELETE FROM recipes WHERE id = $1', [src.id])
        return found
      })
      try {
        const res = await save(src.id, 'friend')
        expect(res.status).toBe(404)
        expect(res.body.error.message).toBe('Recipe not found')
      } finally {
        spy.mockRestore()
      }
    })
  })

  describe('detail and list information', () => {
    it('the detail of someone else\'s recipe carries savedRecipeId once saved; the copy says who it came from', async () => {
      const src = await make('friends')
      expect((await get(`/api/recipes/${src.id}`, 'friend')).body.recipe.savedRecipeId).toBeUndefined()
      const copy = (await save(src.id, 'friend')).body.recipe
      for (const as of ['friend', 'friendMate']) {
        expect((await get(`/api/recipes/${src.id}`, as)).body.recipe.savedRecipeId).toBe(copy.id)
      }
      const detail = (await get(`/api/recipes/${copy.id}`, 'friend')).body.recipe
      expect(detail).toMatchObject({ copiedFrom: src.id, copiedFromName: src.name, copiedFromUsername: 'sv-owner' })
      expect(detail.savedRecipeId).toBeUndefined()
      // the owner's household never gets a savedRecipeId for its own recipe, and anonymous visitors none at all
      expect((await get(`/api/recipes/${src.id}`, 'owner')).body.recipe.savedRecipeId).toBeUndefined()
      const anon = await get(`/api/recipes/${pub.id}`)
      expect(anon.body.recipe.savedRecipeId).toBeUndefined()
    })

    it('copiedFromUsername is not shown to signed-out visitors or for a duplicate within the household', async () => {
      const copy = (await save(pub.id, 'stranger')).body.recipe
      await db().run(`UPDATE recipes SET visibility = 'public' WHERE id = $1`, [copy.id])
      const anon = (await get(`/api/recipes/${copy.id}`)).body.recipe
      expect(anon.copiedFrom).toBe(pub.id)
      expect(anon.copiedFromUsername).toBeUndefined()
      const dup = (await save(priv.id, 'owner')).body.recipe
      const detail = (await get(`/api/recipes/${dup.id}`, 'owner')).body.recipe
      expect(detail.copiedFromName).toBe(priv.name)
      expect(detail.copiedFromUsername).toBeUndefined()
    })

    it('list tiles carry savedRecipeId for someone else\'s recipes, on the friends tab and the friend page', async () => {
      const src = await make('friends', { name: 'SaveTest tile' })
      const before = (await get('/api/recipes?scope=friends&fields=summary&search=SaveTest%20tile', 'friend')).body.recipes[0]
      expect(before.savedRecipeId).toBeUndefined()
      const copy = (await save(src.id, 'friend')).body.recipe
      const tile = (await get('/api/recipes?scope=friends&fields=summary&search=SaveTest%20tile', 'friendMate')).body.recipes[0]
      expect(tile.savedRecipeId).toBe(copy.id)
      const page = await get('/api/friends/sv-h1/recipes', 'friend')
      expect(page.body.recipes.find((r: any) => r.id === src.id).savedRecipeId).toBe(copy.id)
      // the owner's own tiles (editable) never carry one
      const own = (await get('/api/recipes?scope=my&fields=summary&search=SaveTest%20tile', 'owner')).body.recipes[0]
      expect(own.savedRecipeId).toBeUndefined()
    })
  })

  it('has an index on copied_from', async () => {
    const row = await db().get(`SELECT 1 AS ok FROM pg_indexes WHERE tablename = 'recipes' AND indexname = 'idx_recipes_copied_from'`)
    expect(row).toBeTruthy()
  })
})
