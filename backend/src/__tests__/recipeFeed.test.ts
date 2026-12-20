// @ts-nocheck
import request from 'supertest'
import express from 'express'
import { recipeRoutes } from '../routes/recipes'
import { recipeModel } from '../models/recipeModel'
import { commentModel } from '../models/commentModel'
import { PostgreSQLDatabase } from '../models/database-pg'

// Test-only auth: the acting user comes from the x-user header (no header = signed out)
const USERS = {
  me: { id: 'fd-me', householdId: 'fd-h1' },
  mate: { id: 'fd-mate', householdId: 'fd-h1' },
  friend: { id: 'fd-friend', householdId: 'fd-h2' },
  pending: { id: 'fd-pending', householdId: 'fd-h3' },
  stranger: { id: 'fd-stranger', householdId: 'fd-h4' },
  loner: { id: 'fd-loner' }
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
const feed = (who?: string, query = '') => {
  const req = request(app).get(`/api/recipes?scope=feed${query}`)
  return who ? req.set('x-user', who) : req
}
const names = (res: any) => res.body.recipes.map((r: any) => r.name)

const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a])
async function setFriendship(a: string, b: string, status: 'accepted' | 'pending') {
  const [x, y] = pair(a, b)
  await db().run('DELETE FROM household_friendships WHERE household_a = $1 AND household_b = $2', [x, y])
  await db().run(
    `INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household)
     VALUES ($1, $2, $3, $4, $5)`, [`fd-f-${x}-${y}`, x, y, status, a])
}

// createdAt is set explicitly (minutes after a fixed time) so the order is deterministic
const BASE = Date.parse('2026-01-01T00:00:00Z')
const at = (minutes: number) => new Date(BASE + minutes * 60000).toISOString()
async function makeRecipe(name: string, visibility: string, owner = 'fd-me', minutes = 0) {
  const r = await recipeModel.create({
    name: `FeedTest ${name}`, description: 'desc', ingredients: ['1 cup flour'], instructions: ['mix'], language: 'en',
    visibility, userId: owner, householdId: (await db().get('SELECT household_id FROM users WHERE id = $1', [owner])).household_id
  })
  await db().run('UPDATE recipes SET created_at = $1 WHERE id = $2', [at(minutes), r.id])
  return r
}
async function comment(recipeId: string, userId: string, body: string, minutes: number) {
  const c = await commentModel.create(recipeId, userId, body)
  await db().run('UPDATE recipe_comments SET created_at = $1 WHERE id = $2', [at(minutes), c.id])
  return c
}

async function wipe() {
  await db().run(`DELETE FROM recipes WHERE user_id LIKE 'fd-%' OR name LIKE 'FeedTest %'`)
  await db().run(`DELETE FROM household_friendships WHERE id LIKE 'fd-f-%'`)
  await db().run(`UPDATE users SET household_id = NULL WHERE id LIKE 'fd-%'`)
  await db().run(`DELETE FROM households WHERE id LIKE 'fd-h%'`)
  await db().run(`DELETE FROM users WHERE id LIKE 'fd-%'`)
}
async function resetWorld() {
  await wipe()
  for (const h of ['fd-h1', 'fd-h2', 'fd-h3', 'fd-h4', 'fd-h5']) {
    await db().run(`INSERT INTO households (id, name, invite_code, created_by)
      VALUES ($1, $2, $1 || '-code', 'test-user-id')`, [h, `House ${h}`])
  }
  const home: Record<string, string | null> = {
    'fd-me': 'fd-h1', 'fd-mate': 'fd-h1', 'fd-friend': 'fd-h2', 'fd-pending': 'fd-h3', 'fd-stranger': 'fd-h4', 'fd-loner': null
  }
  for (const [id, h] of Object.entries(home)) {
    await db().run(
      `INSERT INTO users (id, email, password_hash, display_name, google_id, username, household_id)
       VALUES ($1, $1 || '@example.com', 'x', $1 || ' Display', $1, $1, $2)`, [id, h])
  }
  await setFriendship('fd-h2', 'fd-h1', 'accepted')
  await setFriendship('fd-h3', 'fd-h1', 'pending')
}

describe('feed (GET /api/recipes?scope=feed)', () => {
  beforeEach(resetWorld)
  afterAll(wipe)

  it('signed-out requests get 401', async () => {
    expect((await feed()).status).toBe(401)
  })

  describe('contents', () => {
    it('own household and friends: friends and public recipes only; everything else is left out', async () => {
      await makeRecipe('mine-friends', 'friends', 'fd-me', 1)
      await makeRecipe('mine-public', 'public', 'fd-me', 2)
      await makeRecipe('mine-household', 'household', 'fd-me', 3)
      await makeRecipe('mate-friends', 'friends', 'fd-mate', 4)
      await makeRecipe('mate-household', 'household', 'fd-mate', 5)
      await makeRecipe('friend-friends', 'friends', 'fd-friend', 6)
      await makeRecipe('friend-public', 'public', 'fd-friend', 7)
      await makeRecipe('friend-household', 'household', 'fd-friend', 8)
      await makeRecipe('pending-friends', 'friends', 'fd-pending', 9)
      await makeRecipe('pending-public', 'public', 'fd-pending', 10)
      await makeRecipe('stranger-friends', 'friends', 'fd-stranger', 11)
      await makeRecipe('stranger-public', 'public', 'fd-stranger', 12)
      await makeRecipe('loner-public', 'public', 'fd-loner', 13)
      const res = await feed('me')
      expect(res.status).toBe(200)
      expect(names(res)).toEqual([
        'FeedTest friend-public', 'FeedTest friend-friends', 'FeedTest mate-friends', 'FeedTest mine-public', 'FeedTest mine-friends'
      ])
      expect(res.body.total).toBe(5)
    })

    it('a housemate sees the same feed; a friend sees the other side', async () => {
      await makeRecipe('mine', 'friends', 'fd-me', 1)
      await makeRecipe('theirs', 'friends', 'fd-friend', 2)
      expect(names(await feed('mate'))).toEqual(['FeedTest theirs', 'FeedTest mine'])
      expect(names(await feed('friend'))).toEqual(['FeedTest theirs', 'FeedTest mine'])
    })

    it('a stranger and a pending friend see only their own', async () => {
      await makeRecipe('mine', 'public', 'fd-me', 1)
      await makeRecipe('stranger', 'public', 'fd-stranger', 2)
      expect(names(await feed('stranger'))).toEqual(['FeedTest stranger'])
      await makeRecipe('pending', 'friends', 'fd-pending', 3)
      expect(names(await feed('pending'))).toEqual(['FeedTest pending'])
    })

    it('a user without a household sees only their own shared recipes', async () => {
      await makeRecipe('loner-friends', 'friends', 'fd-loner', 1)
      await makeRecipe('loner-private', 'household', 'fd-loner', 2)
      await makeRecipe('friend', 'public', 'fd-friend', 3)
      expect(names(await feed('loner'))).toEqual(['FeedTest loner-friends'])
    })

    it('a former friend is gone from the feed, both ways', async () => {
      await makeRecipe('mine', 'friends', 'fd-me', 1)
      await makeRecipe('theirs', 'public', 'fd-friend', 2)
      await db().run(`DELETE FROM household_friendships WHERE id LIKE 'fd-f-%'`)
      expect(names(await feed('me'))).toEqual(['FeedTest mine'])
      expect(names(await feed('friend'))).toEqual(['FeedTest theirs'])
    })

    it('uses the owner\'s CURRENT household: an owner who moved takes the recipes along', async () => {
      await makeRecipe('moved', 'friends', 'fd-stranger', 1)
      expect(names(await feed('me'))).toEqual([])
      // The stranger joins the friend household: now visible to me; the old household loses it
      await db().run(`UPDATE users SET household_id = 'fd-h2' WHERE id = 'fd-stranger'`)
      expect(names(await feed('me'))).toEqual(['FeedTest moved'])
      // An owner who leaves my household takes the recipe out of my feed
      await makeRecipe('mate-left', 'friends', 'fd-mate', 2)
      expect(names(await feed('me'))).toContain('FeedTest mate-left')
      await db().run(`UPDATE users SET household_id = 'fd-h4' WHERE id = 'fd-mate'`)
      expect(names(await feed('me'))).not.toContain('FeedTest mate-left')
    })

    it('changing visibility to private removes a recipe from the feed', async () => {
      const r = await makeRecipe('flip', 'friends', 'fd-friend', 1)
      expect(names(await feed('me'))).toEqual(['FeedTest flip'])
      await db().run(`UPDATE recipes SET visibility = 'household' WHERE id = $1`, [r.id])
      expect(names(await feed('me'))).toEqual([])
    })
  })

  describe('ordering and bumping', () => {
    it('orders by latest activity; a comment bumps, an edit does not', async () => {
      const a = await makeRecipe('a', 'friends', 'fd-friend', 1)
      const b = await makeRecipe('b', 'friends', 'fd-friend', 2)
      const c = await makeRecipe('c', 'friends', 'fd-friend', 3)
      expect(names(await feed('me'))).toEqual(['FeedTest c', 'FeedTest b', 'FeedTest a'])
      await comment(a.id, 'fd-me', 'hi', 10)
      let res = await feed('me')
      expect(names(res)).toEqual(['FeedTest a', 'FeedTest c', 'FeedTest b'])
      expect(res.body.recipes[0]).toMatchObject({
        lastActivityType: 'comment', lastActivityUsername: 'fd-me', lastActivityAt: at(10)
      })
      expect(res.body.recipes[1]).toMatchObject({
        lastActivityType: 'recipe', lastActivityUsername: 'fd-friend', lastActivityAt: at(3)
      })
      // An edit (updated_at) does not bump
      await db().run('UPDATE recipes SET updated_at = $1, name = $2 WHERE id = $3', [at(99), 'FeedTest b edited', b.id])
      res = await feed('me')
      expect(names(res)).toEqual(['FeedTest a', 'FeedTest c', 'FeedTest b edited'])
      // A newer comment on b bumps it above a
      await comment(b.id, 'fd-friend', 'later', 20)
      expect(names(await feed('me'))[0]).toBe('FeedTest b edited')
      // Deleting that comment puts it back
      const latest = await commentModel.listForRecipe(b.id)
      await commentModel.delete(latest[0].id)
      expect(names(await feed('me'))).toEqual(['FeedTest a', 'FeedTest c', 'FeedTest b edited'])
      expect(c.id).toBeTruthy()
    })

    it('a comment older than the recipe cannot happen; equal times count as the recipe', async () => {
      const a = await makeRecipe('a', 'friends', 'fd-friend', 5)
      await comment(a.id, 'fd-me', 'same time', 5)
      const res = await feed('me')
      expect(res.body.recipes[0].lastActivityType).toBe('recipe')
    })

    it('breaks ties by id: same activity time gives a stable order', async () => {
      const ids = []
      for (const n of ['x', 'y', 'z']) ids.push((await makeRecipe(n, 'friends', 'fd-friend', 7)).id)
      const res = await feed('me')
      expect(res.body.recipes.map((r: any) => r.id)).toEqual([...ids].sort())
    })
  })

  describe('pagination', () => {
    it('pages neither repeat nor skip recipes, even with equal times and comments in between', async () => {
      for (let i = 0; i < 9; i++) await makeRecipe(`r${i}`, i % 2 ? 'public' : 'friends', i % 3 ? 'fd-friend' : 'fd-me', i < 4 ? 1 : i)
      const all = (await db().all(`SELECT id FROM recipes WHERE name LIKE 'FeedTest r%'`)).map((r: any) => r.id)
      await comment(all[0], 'fd-friend', 'one', 50)
      await comment(all[1], 'fd-me', 'two', 50)
      const seen = []
      for (const offset of [0, 4, 8]) {
        const res = await feed('me', `&limit=4&offset=${offset}`)
        expect(res.body.total).toBe(9)
        seen.push(...res.body.recipes.map((r: any) => r.id))
      }
      expect(seen).toHaveLength(9)
      expect(new Set(seen).size).toBe(9)
      expect([...seen].sort()).toEqual([...all].sort())
      const whole = await feed('me', '&limit=100')
      expect(whole.body.recipes.map((r: any) => r.id)).toEqual(seen)
    })
  })

  describe('item fields', () => {
    it('has the author, household, comment count and the latest two comments (oldest first)', async () => {
      const r = await makeRecipe('talk', 'friends', 'fd-friend', 1)
      await makeRecipe('quiet', 'friends', 'fd-friend', 2)
      await comment(r.id, 'fd-me', 'first', 10)
      await comment(r.id, 'fd-friend', 'second', 11)
      await comment(r.id, 'fd-mate', 'third', 12)
      const res = await feed('me')
      const quiet = res.body.recipes.find((x: any) => x.name === 'FeedTest quiet')
      const talk = res.body.recipes.find((x: any) => x.name === 'FeedTest talk')
      expect(talk).toMatchObject({
        authorUsername: 'fd-friend', authorHouseholdName: 'House fd-h2', commentCount: 3, visibility: 'friends',
        lastActivityType: 'comment', lastActivityUsername: 'fd-mate', lastActivityAt: at(12)
      })
      expect(talk.latestComments.map((c: any) => [c.username, c.body])).toEqual([['fd-friend', 'second'], ['fd-mate', 'third']])
      expect(Object.keys(talk.latestComments[0]).sort()).toEqual(['body', 'createdAt', 'displayName', 'id', 'username'])
      expect(quiet).toMatchObject({ commentCount: 0, latestComments: [], lastActivityType: 'recipe' })
    })

    it('gives the commenter display name only for own household and friends', async () => {
      await db().run(`INSERT INTO users (id, email, password_hash, display_name, google_id, username, household_id)
        VALUES ('fd-ff', 'fd-ff@example.com', 'x', 'fd-ff Display', 'fd-ff', 'fd-ff', 'fd-h5')`)
      await setFriendship('fd-h5', 'fd-h2', 'accepted')
      const r = await makeRecipe('names', 'friends', 'fd-friend', 1)
      await comment(r.id, 'fd-friend', 'one', 10)
      await comment(r.id, 'fd-ff', 'two', 11)
      const talk = (await feed('me')).body.recipes.find((x: any) => x.name === 'FeedTest names')
      expect(talk.latestComments[0]).toMatchObject({ username: 'fd-friend', displayName: 'fd-friend Display' })
      expect(talk.latestComments[1].username).toBe('fd-ff')
      expect(talk.latestComments[1]).not.toHaveProperty('displayName')
    })

    it('shows comment text unchanged (rendered as text by the client)', async () => {
      const r = await makeRecipe('html', 'friends', 'fd-friend', 1)
      await comment(r.id, 'fd-me', '<img src=x onerror=alert(1)>', 2)
      const res = await feed('me')
      expect(res.body.recipes[0].latestComments[0].body).toBe('<img src=x onerror=alert(1)>')
    })

    it('has no email, password or other private fields, and no import notes or share token', async () => {
      const r = await makeRecipe('secret', 'friends', 'fd-friend', 1)
      await db().run(`UPDATE recipes SET original_text_input = 'private note', share_token = 'tok-123' WHERE id = $1`, [r.id])
      await comment(r.id, 'fd-me', 'hello', 2)
      const res = await feed('me')
      const text = JSON.stringify(res.body)
      expect(text).not.toMatch(/example\.com|password|private note|tok-123|ingredients|instructions|googleId|email/i)
      const allowed = [
        'authorHouseholdName', 'authorUsername', 'blurDataUrl', 'canEdit', 'commentCount', 'cookTimeMinutes', 'createdAt', 'description',
        'householdId', 'id', 'image', 'imageSizes', 'lastActivityAt', 'lastActivityType', 'lastActivityUsername', 'latestComments',
        'name', 'prepTimeMinutes', 'servings', 'tags', 'totalTimeMinutes', 'updatedAt', 'userId', 'visibility'
      ]
      for (const key of Object.keys(res.body.recipes[0])) expect(allowed).toContain(key)
      expect(res.body.recipes[0].canEdit).toBe(false)
    })

    it('does not leak a non-friend commenter display name, and items only have the allowed keys', async () => {
      const r = await makeRecipe('leak', 'public', 'fd-friend', 1)
      await comment(r.id, 'fd-stranger', 'from a stranger', 10)
      const photoComment = await commentModel.create(r.id, 'fd-friend', 'with photo', '11111111-1111-1111-1111-111111111111')
      await db().run('UPDATE recipe_comments SET created_at = $1 WHERE id = $2', [at(11), photoComment.id])
      const res = await feed('me')
      const item = res.body.recipes.find((x: any) => x.name === 'FeedTest leak')
      const stranger = item.latestComments.find((c: any) => c.username === 'fd-stranger')
      expect(stranger).toBeDefined()
      expect(stranger).not.toHaveProperty('displayName')
      expect(JSON.stringify(res.body)).not.toContain('fd-stranger Display')
      const commentKeys = ['body', 'createdAt', 'displayName', 'id', 'imageUrl', 'username']
      for (const c of item.latestComments) for (const key of Object.keys(c)) expect(commentKeys).toContain(key)
      expect(item.lastActivityType).toBe('comment_photo')
      const photoKeys = ['body', 'commentId', 'createdAt', 'displayName', 'imageUrl', 'username']
      expect(item.latestPhoto).toBeDefined()
      for (const key of Object.keys(item.latestPhoto)) expect(photoKeys).toContain(key)
    })

    it('marks own household recipes as editable', async () => {
      await makeRecipe('mine', 'friends', 'fd-mate', 1)
      expect((await feed('me')).body.recipes[0].canEdit).toBe(true)
    })

    it('uses a bounded number of queries for a page (no N+1)', async () => {
      for (let i = 0; i < 6; i++) {
        const r = await makeRecipe(`q${i}`, 'friends', 'fd-friend', i)
        await comment(r.id, 'fd-me', `c${i}`, 20 + i)
      }
      const spy = jest.spyOn(db(), 'all')
      const getSpy = jest.spyOn(db(), 'get')
      await feed('me', '&limit=6')
      const calls = spy.mock.calls.length + getSpy.mock.calls.length
      spy.mockRestore()
      getSpy.mockRestore()
      expect(calls).toBeGreaterThan(0)
      expect(calls).toBeLessThanOrEqual(5)
    })
  })

  it('other scopes are unchanged by the feed', async () => {
    await makeRecipe('private', 'household', 'fd-me', 1)
    const res = await request(app).get('/api/recipes?scope=my').set('x-user', 'me')
    expect(res.body.recipes.map((r: any) => r.name)).toEqual(['FeedTest private'])
    expect(res.body.recipes[0].latestComments).toBeUndefined()
  })
})
