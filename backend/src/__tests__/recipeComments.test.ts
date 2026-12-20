// @ts-nocheck
import request from 'supertest'
import express from 'express'
import { readFileSync } from 'fs'
import { join } from 'path'
import { recipeRoutes } from '../routes/recipes'
import { commentRoutes } from '../routes/comments'
import { recipeModel } from '../models/recipeModel'
import { commentModel } from '../models/commentModel'
import { PostgreSQLDatabase } from '../models/database-pg'

// Test-only auth: the acting user comes from the x-user header (no header = signed out)
const USERS = {
  owner: { id: 'cm-owner', householdId: 'cm-h1' },
  mate: { id: 'cm-mate', householdId: 'cm-h1' },
  friend: { id: 'cm-friend', householdId: 'cm-h2' },
  pending: { id: 'cm-pending', householdId: 'cm-h3' },
  stranger: { id: 'cm-stranger', householdId: 'cm-h4' },
  newmate: { id: 'cm-newmate', householdId: 'cm-h5' }
}
const app = express()
app.use(express.json())
app.use((req: any, _res, next) => {
  const u = USERS[req.header('x-user') as string]
  if (u) req.user = u
  next()
})
app.use('/api/recipes', recipeRoutes)
app.use('/api/comments', commentRoutes)
app.use((error: any, _req: any, res: any, _next: any) => {
  res.status(error.statusCode || error.status || 500).json({ error: { message: error.message } })
})

const db = () => PostgreSQLDatabase.getInstance()
const as = (req: request.Test, who?: string) => (who ? req.set('x-user', who) : req)
const post = (id: string, who: string | undefined, body: any) =>
  as(request(app).post(`/api/recipes/${id}/comments`), who).send({ body })
const list = (id: string, who?: string, query = '') => as(request(app).get(`/api/recipes/${id}/comments${query}`), who)

const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a])
async function setFriendship(a: string, b: string, status: 'accepted' | 'pending' | null) {
  const [x, y] = pair(a, b)
  await db().run('DELETE FROM household_friendships WHERE household_a = $1 AND household_b = $2', [x, y])
  if (status) {
    await db().run(
      `INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household)
       VALUES ($1, $2, $3, $4, $5)`, [`cm-f-${x}-${y}`, x, y, status, a])
  }
}

const makeRecipe = (visibility: string, userId = 'cm-owner', householdId = 'cm-h1') =>
  recipeModel.create({
    name: `CommentTest ${visibility} ${Math.random().toString(36).slice(2, 8)}`,
    description: 'desc', ingredients: ['1 cup flour'], instructions: ['mix'], language: 'en',
    visibility, userId, householdId
  })

async function wipe() {
  await db().run(`DELETE FROM recipes WHERE user_id LIKE 'cm-%' OR name LIKE 'CommentTest %'`)
  await db().run(`DELETE FROM household_friendships WHERE id LIKE 'cm-f-%'`)
  await db().run(`UPDATE users SET household_id = NULL WHERE id LIKE 'cm-%'`)
  await db().run(`DELETE FROM households WHERE id LIKE 'cm-h%'`)
  await db().run(`DELETE FROM users WHERE id LIKE 'cm-%'`)
}

async function resetWorld() {
  await wipe()
  for (const h of ['cm-h1', 'cm-h2', 'cm-h3', 'cm-h4', 'cm-h5']) {
    await db().run(`INSERT INTO households (id, name, invite_code, created_by)
      VALUES ($1, $2, $1 || '-code', 'test-user-id')`, [h, `House ${h}`])
  }
  for (const id of ['cm-owner', 'cm-mate', 'cm-friend', 'cm-pending', 'cm-stranger', 'cm-newmate']) {
    await db().run(
      `INSERT INTO users (id, email, password_hash, display_name, google_id, username)
       VALUES ($1, $1 || '@example.com', 'x', $1 || ' Display', $1, $1)`, [id])
  }
  const home: Record<string, string> = {
    'cm-owner': 'cm-h1', 'cm-mate': 'cm-h1', 'cm-friend': 'cm-h2', 'cm-pending': 'cm-h3',
    'cm-stranger': 'cm-h4', 'cm-newmate': 'cm-h5'
  }
  for (const [u, h] of Object.entries(home)) await db().run('UPDATE users SET household_id = $1 WHERE id = $2', [h, u])
  await setFriendship('cm-h2', 'cm-h1', 'accepted')
  await setFriendship('cm-h3', 'cm-h1', 'pending')
}

describe('recipe comments', () => {
  beforeEach(resetWorld)
  afterAll(wipe)

  describe('who may comment', () => {
    // [visibility][actor] -> may read and write comments
    const MAY: Record<string, string[]> = {
      household: ['owner', 'mate'],
      friends: ['owner', 'mate', 'friend'],
      public: ['owner', 'mate', 'friend']
    }
    for (const vis of ['household', 'friends', 'public']) {
      for (const actor of ['owner', 'mate', 'friend', 'pending', 'stranger']) {
        it(`${vis} recipe, ${actor}`, async () => {
          const r = await makeRecipe(vis)
          const allowed = MAY[vis].includes(actor)
          const posted = await post(r.id, actor, 'hello')
          expect(posted.status).toBe(allowed ? 201 : 404)
          const listed = await list(r.id, actor)
          expect(listed.status).toBe(allowed ? 200 : 404)
          if (allowed) expect(listed.body.comments.map((c: any) => c.body)).toEqual(['hello'])
          else expect(JSON.stringify([posted.body, listed.body])).not.toMatch(/hello|comments"/)
          const count = await db().get('SELECT COUNT(*) AS n FROM recipe_comments WHERE recipe_id = $1', [r.id])
          expect(Number(count.n)).toBe(allowed ? 1 : 0)
        })
      }
    }

    it('signed out gets 401 and learns nothing', async () => {
      const r = await makeRecipe('public')
      expect((await list(r.id)).status).toBe(401)
      expect((await post(r.id, undefined, 'x')).status).toBe(401)
    })

    it('a share-token holder gets 404 (a token grants view and copy only)', async () => {
      const r = await makeRecipe('household')
      const { share_token } = await db().get('SELECT share_token FROM recipes WHERE id = $1', [r.id])
      await commentModel.create(r.id, 'cm-owner', 'secret')
      const res = await list(r.id, 'stranger', `?s=${share_token}`)
      expect(res.status).toBe(404)
      expect(JSON.stringify(res.body)).not.toContain('secret')
      expect((await as(request(app).post(`/api/recipes/${r.id}/comments?s=${share_token}`), 'stranger').send({ body: 'hi' })).status).toBe(404)
      // the token still opens the recipe itself
      expect((await as(request(app).get(`/api/recipes/${r.id}?s=${share_token}`), 'stranger')).status).toBe(200)
    })

    it('a missing recipe looks the same as a forbidden one', async () => {
      const r = await makeRecipe('household')
      const missing = await list('does-not-exist', 'stranger')
      const forbidden = await list(r.id, 'stranger')
      expect([missing.status, missing.body]).toEqual([forbidden.status, forbidden.body])
    })

    it('a former friend loses access at once, and the comments disappear for them', async () => {
      const r = await makeRecipe('friends')
      expect((await post(r.id, 'friend', 'while friends')).status).toBe(201)
      await setFriendship('cm-h2', 'cm-h1', null)
      expect((await list(r.id, 'friend')).status).toBe(404)
      expect((await post(r.id, 'friend', 'again')).status).toBe(404)
      // the housemates still see it
      expect((await list(r.id, 'mate')).body.comments).toHaveLength(1)
    })

    it('an owner who changed household: the recipe follows, access uses the CURRENT household', async () => {
      const r = await makeRecipe('friends')
      await db().run(`UPDATE users SET household_id = 'cm-h5' WHERE id = 'cm-owner'`)
      USERS.owner.householdId = 'cm-h5'
      try {
        expect((await list(r.id, 'mate')).status).toBe(404) // old housemate (not a friend of h5)
        expect((await list(r.id, 'friend')).status).toBe(404) // friend of the old household only
        expect((await list(r.id, 'newmate')).status).toBe(200) // new housemate
        expect((await list(r.id, 'owner')).status).toBe(200)
      } finally {
        USERS.owner.householdId = 'cm-h1'
      }
    })

    it('an owner without a household can comment on their own recipe', async () => {
      const r = await makeRecipe('household')
      await db().run(`UPDATE users SET household_id = NULL WHERE id = 'cm-owner'`)
      const noHousehold = { id: 'cm-owner' }
      USERS.solo = noHousehold
      try {
        expect((await post(r.id, 'solo', 'note to self')).status).toBe(201)
        expect((await list(r.id, 'mate')).status).toBe(404)
      } finally {
        delete USERS.solo
      }
    })
  })

  describe('reading comments', () => {
    it('lists oldest first with @username and display name, and nothing private', async () => {
      const r = await makeRecipe('friends')
      await post(r.id, 'owner', 'first')
      await post(r.id, 'friend', 'second')
      await post(r.id, 'mate', 'third')
      const res = await list(r.id, 'friend')
      expect(res.body.comments.map((c: any) => c.body)).toEqual(['first', 'second', 'third'])
      expect(res.body.comments[1]).toEqual({
        id: expect.any(String), username: 'cm-friend', displayName: 'cm-friend Display', // own comment: own household
        body: 'second', createdAt: expect.any(String), canDelete: true
      })
      expect(JSON.stringify(res.body)).not.toMatch(/@example\.com|password|userId|cm-h\d|google/i)
    })

    it('display names only for the viewer\'s own household and friends; others get the username only', async () => {
      // cm-h5 (newmate) becomes a friend of the owner's household but not of the commenter's (cm-h2)
      await setFriendship('cm-h5', 'cm-h1', 'accepted')
      const r = await makeRecipe('friends')
      await post(r.id, 'friend', 'by friend')
      const shown = async (who: string) => (await list(r.id, who)).body.comments[0]
      // the commenter's household and a friend of its household see it
      expect((await shown('friend')).displayName).toBe('cm-friend Display')
      expect((await shown('owner')).displayName).toBe('cm-friend Display')
      // a friend of the recipe's owner who is no friend of the commenter: username only
      const other = await shown('newmate')
      expect(other.username).toBe('cm-friend')
      expect(other).not.toHaveProperty('displayName')
      expect(JSON.stringify(other)).not.toContain('Display')
      // the response to posting follows the same rule
      const posted = await post(r.id, 'newmate', 'by newmate')
      expect(posted.body.comment.displayName).toBe('cm-newmate Display')
      // once the friendship ends, the name is gone for the former friends
      await setFriendship('cm-h2', 'cm-h1', null)
      expect((await shown('owner'))).not.toHaveProperty('displayName')
    })

    it('canDelete: own comments, plus everything for the recipe household', async () => {
      const r = await makeRecipe('friends')
      await post(r.id, 'owner', 'by owner')
      await post(r.id, 'friend', 'by friend')
      const seen = async (who: string) =>
        Object.fromEntries((await list(r.id, who)).body.comments.map((c: any) => [c.body, c.canDelete]))
      expect(await seen('friend')).toEqual({ 'by owner': false, 'by friend': true })
      expect(await seen('mate')).toEqual({ 'by owner': true, 'by friend': true })
    })
  })

  describe('validation and text', () => {
    it('trims the text and stores it trimmed', async () => {
      const r = await makeRecipe('friends')
      const res = await post(r.id, 'friend', '   nice one \n')
      expect(res.status).toBe(201)
      expect(res.body.comment.body).toBe('nice one')
      expect(res.body.comment.username).toBe('cm-friend')
    })

    it.each([[''], ['   \n\t '], [undefined], [null], [42], [['a']], [{ a: 1 }]])('rejects %j', async (body) => {
      const r = await makeRecipe('friends')
      const res = await post(r.id, 'friend', body)
      expect(res.status).toBe(400)
      expect(res.body.error.message).toMatch(/between 1 and 1000 characters/)
    })

    it('allows 1000 characters and rejects 1001 (counted in characters, not bytes)', async () => {
      const r = await makeRecipe('friends')
      expect((await post(r.id, 'friend', 'a'.repeat(1000))).status).toBe(201)
      expect((await post(r.id, 'friend', 'a'.repeat(1001))).status).toBe(400)
      expect((await post(r.id, 'friend', '🍕'.repeat(1000))).status).toBe(201)
      expect((await post(r.id, 'friend', '🍕'.repeat(1001))).status).toBe(400)
      // the trimmed length counts: padding does not push a valid comment over
      expect((await post(r.id, 'friend', ` ${'a'.repeat(1000)} `)).status).toBe(201)
    })

    it('keeps HTML as plain text, returned unchanged for the client to render as text', async () => {
      const r = await makeRecipe('friends')
      const html = '<script>alert(1)</script> <b>bold</b> & **md**'
      const res = await post(r.id, 'friend', html)
      expect(res.body.comment.body).toBe(html)
      expect((await list(r.id, 'owner')).body.comments[0].body).toBe(html)
    })

    it('validates only after the access check (a stranger sees 404, not 400)', async () => {
      const r = await makeRecipe('household')
      expect((await post(r.id, 'stranger', '')).status).toBe(404)
    })
  })

  describe('deleting', () => {
    const del = (id: string, who?: string) => as(request(app).delete(`/api/comments/${id}`), who)
    const exists = async (id: string) => Boolean(await db().get('SELECT id FROM recipe_comments WHERE id = $1', [id]))

    it('the author can delete their own comment', async () => {
      const r = await makeRecipe('friends')
      const c = (await post(r.id, 'friend', 'mine')).body.comment
      expect((await del(c.id, 'friend')).status).toBe(204)
      expect(await exists(c.id)).toBe(false)
    })

    it('any member of the recipe household can delete any comment', async () => {
      const r = await makeRecipe('friends')
      const c = (await post(r.id, 'friend', 'rude')).body.comment
      expect((await del(c.id, 'mate')).status).toBe(204)
      const c2 = (await post(r.id, 'friend', 'rude 2')).body.comment
      expect((await del(c2.id, 'owner')).status).toBe(204)
    })

    it('a friend cannot delete someone else\'s comment (403)', async () => {
      const r = await makeRecipe('friends')
      const c = (await post(r.id, 'owner', 'mine')).body.comment
      expect((await del(c.id, 'friend')).status).toBe(403)
      expect(await exists(c.id)).toBe(true)
    })

    it('strangers, pending friends and signed-out visitors cannot delete (404, 404, 401)', async () => {
      const r = await makeRecipe('public')
      const c = (await post(r.id, 'owner', 'keep')).body.comment
      expect((await del(c.id, 'stranger')).status).toBe(404)
      expect((await del(c.id, 'pending')).status).toBe(404)
      expect((await del(c.id)).status).toBe(401)
      expect(await exists(c.id)).toBe(true)
    })

    it('an author who lost access (unfriended) can no longer delete; the household still can', async () => {
      const r = await makeRecipe('friends')
      const c = (await post(r.id, 'friend', 'old')).body.comment
      await setFriendship('cm-h2', 'cm-h1', null)
      expect((await del(c.id, 'friend')).status).toBe(404)
      expect(await exists(c.id)).toBe(true)
      expect((await del(c.id, 'mate')).status).toBe(204)
    })

    it('an author who joined the recipe household can delete their old comments (household member)', async () => {
      const r = await makeRecipe('friends')
      const c = (await post(r.id, 'friend', 'hi')).body.comment
      await db().run(`UPDATE users SET household_id = 'cm-h1' WHERE id = 'cm-friend'`)
      USERS.friend.householdId = 'cm-h1'
      try {
        expect((await del(c.id, 'friend')).status).toBe(204)
      } finally {
        USERS.friend.householdId = 'cm-h2'
      }
    })

    it('answers 404 for a missing comment', async () => {
      expect((await del('nope', 'owner')).status).toBe(404)
    })
  })

  describe('recipe detail response', () => {
    const detail = async (id: string, who?: string, query = '') =>
      (await as(request(app).get(`/api/recipes/${id}${query}`), who)).body.recipe

    it('gives count and canComment to household and friends, and the author with display name to housemates and friends, not the owner', async () => {
      const r = await makeRecipe('friends')
      await post(r.id, 'owner', 'one')
      await post(r.id, 'friend', 'two')
      expect(await detail(r.id, 'owner')).toMatchObject({ canComment: true, commentCount: 2 })
      expect((await detail(r.id, 'owner')).authorUsername).toBeUndefined()
      expect(await detail(r.id, 'mate')).toMatchObject({ canComment: true, authorUsername: 'cm-owner', authorDisplayName: 'cm-owner Display' })
      const friend = await detail(r.id, 'friend')
      expect(friend).toMatchObject({ canComment: true, commentCount: 2, authorUsername: 'cm-owner' })
      expect(friend).not.toHaveProperty('authorHouseholdName')
    })

    it('sends the author username on a Public recipe to everyone, but the display name only to household and friends', async () => {
      const r = await makeRecipe('public')
      const { share_token } = await db().get('SELECT share_token FROM recipes WHERE id = $1', [r.id])
      for (const rec of [await detail(r.id, 'stranger'), await detail(r.id), await detail(r.id, 'stranger', `?s=${share_token}`)]) {
        expect(rec.authorUsername).toBe('cm-owner')
        expect(rec).not.toHaveProperty('authorDisplayName')
      }
      expect(await detail(r.id, 'friend')).toMatchObject({ authorUsername: 'cm-owner', authorDisplayName: 'cm-owner Display' })
      expect(await detail(r.id, 'mate')).toMatchObject({ authorUsername: 'cm-owner', authorDisplayName: 'cm-owner Display' })
      expect(await detail(r.id, 'owner')).not.toHaveProperty('authorUsername')
    })

    it('sends no display name to a pending friend', async () => {
      const r = await makeRecipe('public')
      expect(await detail(r.id, 'pending')).toMatchObject({ authorUsername: 'cm-owner' })
      expect(await detail(r.id, 'pending')).not.toHaveProperty('authorDisplayName')
    })

    it('says nothing about comments to anyone else', async () => {
      const r = await makeRecipe('public')
      await post(r.id, 'owner', 'one')
      const { share_token } = await db().get('SELECT share_token FROM recipes WHERE id = $1', [r.id])
      for (const rec of [await detail(r.id, 'stranger'), await detail(r.id, 'pending'), await detail(r.id), await detail(r.id, 'stranger', `?s=${share_token}`)]) {
        expect(rec.name).toBe(r.name)
        for (const key of ['canComment', 'commentCount', 'authorHouseholdName']) expect(rec).not.toHaveProperty(key)
      }
    })

    it('reports zero for a recipe without comments', async () => {
      const r = await makeRecipe('household')
      expect(await detail(r.id, 'mate')).toMatchObject({ canComment: true, commentCount: 0 })
    })

    it('a former friend gets no comment fields', async () => {
      const r = await makeRecipe('public')
      await post(r.id, 'friend', 'x')
      await setFriendship('cm-h2', 'cm-h1', null)
      expect(await detail(r.id, 'friend')).not.toHaveProperty('commentCount')
    })
  })

  describe('cascade', () => {
    it('deleting the recipe deletes its comments', async () => {
      const r = await makeRecipe('friends')
      await post(r.id, 'friend', 'bye')
      await db().run('DELETE FROM recipes WHERE id = $1', [r.id])
      expect(await db().all('SELECT id FROM recipe_comments WHERE recipe_id = $1', [r.id])).toEqual([])
    })

    it('deleting the author deletes their comments, and keeps the others', async () => {
      const r = await makeRecipe('friends')
      await post(r.id, 'friend', 'gone')
      await post(r.id, 'owner', 'stays')
      await db().run(`DELETE FROM users WHERE id = 'cm-friend'`)
      expect((await list(r.id, 'owner')).body.comments.map((c: any) => c.body)).toEqual(['stays'])
    })
  })

  describe('model helpers for the feed', () => {
    it('countsFor and latestFor give counts and the latest two per recipe, oldest first', async () => {
      const a = await makeRecipe('friends')
      const b = await makeRecipe('friends')
      const none = await makeRecipe('friends')
      for (const t of ['a1', 'a2', 'a3']) await post(a.id, 'owner', t)
      await post(b.id, 'friend', 'b1')
      const counts = await commentModel.countsFor([a.id, b.id, none.id])
      expect([counts.get(a.id), counts.get(b.id), counts.get(none.id)]).toEqual([3, 1, undefined])
      const latest = await commentModel.latestFor([a.id, b.id, none.id], 2)
      expect(latest.get(a.id).map((c: any) => c.body)).toEqual(['a2', 'a3'])
      expect(latest.get(b.id).map((c: any) => c.body)).toEqual(['b1'])
      expect(latest.has(none.id)).toBe(false)
      expect((await commentModel.countsFor([])).size).toBe(0)
      expect((await commentModel.latestFor([])).size).toBe(0)
    })
  })

  describe('schema', () => {
    const migration = readFileSync(join(__dirname, '../../migrations/20261219_08_recipe_comments.sql'), 'utf8')

    it('has the table and the (recipe_id, created_at) index', async () => {
      const idx = await db().get(`SELECT indexdef FROM pg_indexes WHERE indexname = 'idx_recipe_comments_recipe_created'`)
      expect(idx.indexdef).toMatch(/\(recipe_id, created_at\)/)
    })

    it('the migration is safe to repeat on a populated table and keeps the data', async () => {
      const r = await makeRecipe('friends')
      await post(r.id, 'friend', 'kept')
      await db().query(`${migration}\n${migration}`)
      expect((await list(r.id, 'owner')).body.comments.map((c: any) => c.body)).toEqual(['kept'])
    })

    it('the database refuses an empty or too long body', async () => {
      const r = await makeRecipe('friends')
      await expect(db().run(`INSERT INTO recipe_comments (id, recipe_id, user_id, body) VALUES ('cm-bad', $1, 'cm-owner', '')`, [r.id])).rejects.toThrow()
      await expect(db().run(`INSERT INTO recipe_comments (id, recipe_id, user_id, body) VALUES ('cm-bad', $1, 'cm-owner', $2)`, [r.id, 'a'.repeat(1001)])).rejects.toThrow()
    })
  })
})
