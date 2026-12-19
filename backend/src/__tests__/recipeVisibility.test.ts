// @ts-nocheck
import request from 'supertest'
import express from 'express'
import { readFileSync } from 'fs'
import { join } from 'path'

jest.mock('../services/recipeEnhancementService', () => ({
  recipeEnhancementService: {
    enhanceRecipe: jest.fn().mockResolvedValue({
      cookingTips: ['tip'], traditionalNotes: 'bg', modernVariations: [], troubleshooting: [],
      servingSuggestions: [], storageNotes: ''
    })
  }
}))

import { recipeRoutes } from '../routes/recipes'
import { friendRoutes } from '../routes/friends'
import { recipeModel } from '../models/recipeModel'
import { PostgreSQLDatabase } from '../models/database-pg'

// Test-only auth: the acting user comes from the x-user header (no header = anonymous)
const USERS = {
  owner: { id: 'vm-owner', householdId: 'vm-h1' },
  mate: { id: 'vm-mate', householdId: 'vm-h1' },
  friend: { id: 'vm-friend', householdId: 'vm-h2' },
  pending: { id: 'vm-pending', householdId: 'vm-h3' },
  stranger: { id: 'vm-stranger', householdId: 'vm-h4' },
  // used to be in vm-h1, has left and has no household now
  ex: { id: 'vm-ex' }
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
  res.status(error.statusCode || error.status || 500).json({ error: { message: error.message, ...(error.code && { code: error.code }) } })
})

const db = () => PostgreSQLDatabase.getInstance()
const VIS = ['household', 'friends', 'public'] as const
const ACTORS = ['owner', 'mate', 'friend', 'pending', 'ex', 'stranger', 'anonymous', 'tokenHolder'] as const
type Actor = typeof ACTORS[number]

// The acting header for an actor (the share-token holder is an unrelated signed-in user)
const who = (a: Actor): string | undefined => (a === 'anonymous' ? undefined : a === 'tokenHolder' ? 'stranger' : a)
const as = (req: request.Test, a: Actor) => (who(a) ? req.set('x-user', who(a)!) : req)

// Expected outcomes per [visibility][actor]
const CAN_VIEW: Record<string, Actor[]> = {
  household: ['owner', 'mate', 'tokenHolder'],
  friends: ['owner', 'mate', 'friend', 'tokenHolder'],
  public: [...ACTORS]
}
// The main list/search/tags show the viewer's own household plus public recipes. A friends' recipe is
// reached through the friend page, never through the main listing.
const IN_MAIN_LIST: Record<string, Actor[]> = {
  household: ['owner', 'mate'],
  friends: ['owner', 'mate'],
  public: [...ACTORS]
}
const CAN_EDIT: Actor[] = ['owner', 'mate']
const CAN_COPY: Record<string, Actor[]> = {
  household: ['owner', 'mate', 'tokenHolder'],
  friends: ['owner', 'mate', 'friend', 'tokenHolder'],
  public: ['owner', 'mate', 'friend', 'pending', 'ex', 'stranger', 'tokenHolder']
}

const recipes: Record<string, any> = {}
const tagOf = (vis: string) => `vmtag${vis}`

async function makeRecipe(visibility: string, over: any = {}) {
  return recipeModel.create({
    name: `VisMatrix ${visibility} ${Math.random().toString(36).slice(2, 8)}`,
    description: 'desc', ingredients: ['1 cup flour'], instructions: ['mix'], language: 'en',
    visibility, tags: [tagOf(visibility)], userId: 'vm-owner', householdId: 'vm-h1',
    originalScrapedData: '{"raw":1}', originalTextInput: 'raw text', importAdditionalContext: 'personal note',
    ...over
  })
}

const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a])
async function setFriendship(a: string, b: string, status: 'accepted' | 'pending' | null) {
  const [x, y] = pair(a, b)
  await db().run('DELETE FROM household_friendships WHERE household_a = $1 AND household_b = $2', [x, y])
  if (status) {
    await db().run(
      `INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household)
       VALUES ($1, $2, $3, $4, $5)`, [`vm-f-${x}-${y}`, x, y, status, a])
  }
}

async function wipe() {
  await db().run(`DELETE FROM shopping_lists WHERE user_id LIKE 'vm-%'`)
  await db().run(`DELETE FROM recipes WHERE user_id LIKE 'vm-%' OR name LIKE 'VisMatrix %'`)
  await db().run(`DELETE FROM household_friendships WHERE id LIKE 'vm-f-%'`)
  await db().run(`UPDATE users SET household_id = NULL WHERE id LIKE 'vm-%'`)
  await db().run(`DELETE FROM households WHERE id LIKE 'vm-h%' OR id = 'vm-new'`)
  await db().run(`DELETE FROM users WHERE id LIKE 'vm-%'`)
}

async function resetWorld() {
  await wipe()
  for (const h of ['vm-h1', 'vm-h2', 'vm-h3', 'vm-h4']) {
    await db().run(`INSERT INTO households (id, name, invite_code, created_by)
      VALUES ($1, $1, $1 || '-code', 'test-user-id')`, [h])
  }
  for (const id of ['vm-owner', 'vm-mate', 'vm-friend', 'vm-pending', 'vm-stranger', 'vm-ex']) {
    await db().run(
      `INSERT INTO users (id, email, password_hash, display_name, google_id, username)
       VALUES ($1, $1 || '@example.com', 'x', $1, $1, $1)`, [id])
  }
  await db().run(`UPDATE users SET household_id = 'vm-h1' WHERE id IN ('vm-owner','vm-mate')`)
  await db().run(`UPDATE users SET household_id = 'vm-h2' WHERE id = 'vm-friend'`)
  await db().run(`UPDATE users SET household_id = 'vm-h3' WHERE id = 'vm-pending'`)
  await db().run(`UPDATE users SET household_id = 'vm-h4' WHERE id = 'vm-stranger'`)
  await setFriendship('vm-h2', 'vm-h1', 'accepted')
  await setFriendship('vm-h3', 'vm-h1', 'pending')
}

describe('recipe visibility', () => {
  beforeAll(async () => {
    await resetWorld()
    for (const v of VIS) recipes[v] = await makeRecipe(v)
  })
  afterAll(wipe)

  const listNames = async (actor: Actor, query: Record<string, string> = {}) => {
    const res = await as(request(app).get('/api/recipes'), actor).query({ scope: 'all', ...query })
    expect(res.status).toBe(200)
    return res.body.recipes.map((r: any) => r.name)
  }

  describe('access matrix: owner, housemate, friend, pending friend, ex-member, stranger, anonymous, share-token holder', () => {
    for (const vis of VIS) {
      describe(`${vis} recipe`, () => {
        it.each(ACTORS)('view: %s', async (actor) => {
          const r = recipes[vis]
          const query = actor === 'tokenHolder' ? `?s=${await token(r.id)}` : ''
          const res = await as(request(app).get(`/api/recipes/${r.id}${query}`), actor)
          expect(res.status).toBe(CAN_VIEW[vis].includes(actor) ? 200 : 404)
          if (res.status === 200) {
            // only the owner's household can edit; a token or friend view is read-only and has no token
            expect(res.body.recipe.canEdit).toBe(CAN_EDIT.includes(actor))
            expect(res.body.recipe.shareToken === undefined).toBe(!CAN_EDIT.includes(actor))
          } else {
            expect(JSON.stringify(res.body)).not.toContain(r.name)
          }
        })

        it.each(ACTORS)('list, search and tags: %s', async (actor) => {
          const r = recipes[vis]
          const shown = IN_MAIN_LIST[vis].includes(actor)
          expect((await listNames(actor)).includes(r.name)).toBe(shown)
          expect((await listNames(actor, { search: r.name })).includes(r.name)).toBe(shown)
          // the public tab is what is out there beyond your own household
          const publicOnly = vis === 'public' && !CAN_EDIT.includes(actor)
          expect((await listNames(actor, { scope: 'public' })).includes(r.name)).toBe(publicOnly)
          // tags: the same rule as the list, in every scope
          for (const scope of ['all', 'my', 'public']) {
            const res = await as(request(app).get('/api/recipes/tags'), actor).query({ scope })
            expect(res.status).toBe(200)
            const has = res.body.tags.map((t: string) => t.toLowerCase()).includes(tagOf(vis))
            const expected = scope === 'public' ? publicOnly
              : scope === 'my' ? (actor === 'anonymous' ? vis === 'public' : CAN_EDIT.includes(actor))
              : shown
            expect({ scope, has }).toEqual({ scope, has: expected })
          }
          // no scope: own recipes' tags when signed in, public ones when signed out
          const dflt = await as(request(app).get('/api/recipes/tags'), actor)
          const dfltHas = dflt.body.tags.map((t: string) => t.toLowerCase()).includes(tagOf(vis))
          const signedIn = actor !== 'anonymous'
          expect(dfltHas).toBe(signedIn ? CAN_EDIT.includes(actor) : vis === 'public')
        })

        it.each(ACTORS)('edit: %s', async (actor) => {
          if (actor === 'anonymous') return // the route needs a login; test mode skips it (see the delete check below)
          const r = recipes[vis]
          const res = await as(request(app).put(`/api/recipes/${r.id}`), actor).send({ description: `edited by ${actor}` })
          expect(res.status).toBe(CAN_EDIT.includes(actor) ? 200 : 403)
          if (res.status === 200) expect(res.body.recipe.canEdit).toBe(true)
        })

        it.each(ACTORS)('delete: %s', async (actor) => {
          const r = await makeRecipe(vis)
          const res = await as(request(app).delete(`/api/recipes/${r.id}`), actor)
          const expected = actor === 'anonymous' ? 401 : CAN_EDIT.includes(actor) ? 204 : 403
          expect(res.status).toBe(expected)
          const stillThere = await db().get('SELECT id FROM recipes WHERE id = $1', [r.id])
          expect(Boolean(stillThere)).toBe(expected !== 204)
        })

        it.each(ACTORS)('copy: %s', async (actor) => {
          const r = recipes[vis]
          const body = actor === 'tokenHolder' ? { shareToken: await token(r.id) } : {}
          const res = await as(request(app).post(`/api/recipes/${r.id}/copy`), actor).send(body)
          // the share-token holder is the stranger, who may have saved it already: that answers 200 with the same copy
          const saved = actor === 'tokenHolder' && CAN_COPY[vis].includes('stranger')
          const expected = actor === 'anonymous' ? 401 : saved ? 200 : CAN_COPY[vis].includes(actor) ? 201 : 403
          expect(res.status).toBe(expected)
          if (res.status === 201 || res.status === 200) {
            expect(res.body.alreadySaved).toBe(saved)
            // a copy is always private and never leaks the owner's raw import notes to another household
            expect(res.body.recipe.visibility).toBe('household')
            expect(res.body.recipe.userId).toBe(USERS[who(actor)!].id)
            const row = await db().get('SELECT original_text_input, import_additional_context FROM recipes WHERE id = $1', [res.body.recipe.id])
            if (!['owner', 'mate'].includes(actor)) {
              expect(row.original_text_input).toBeNull()
              expect(row.import_additional_context).toBeNull()
            }
          }
        })
      })
    }

    it('friend page: friends see friends and public recipes, never private ones; everyone else gets 404 (401 signed out)', async () => {
      const names = (res: any) => res.body.recipes.map((r: any) => r.name)
      const friend = await request(app).get('/api/friends/vm-h1/recipes').set('x-user', 'friend')
      expect(friend.status).toBe(200)
      expect(names(friend)).toEqual(expect.arrayContaining([recipes.friends.name, recipes.public.name]))
      expect(names(friend)).not.toContain(recipes.household.name)
      expect(friend.body.recipes.every((r: any) => r.canEdit === false)).toBe(true)
      for (const a of ['pending', 'ex', 'stranger', 'mate', 'owner']) {
        expect((await request(app).get('/api/friends/vm-h1/recipes').set('x-user', a)).status).toBe(404)
      }
      expect((await request(app).get('/api/friends/vm-h1/recipes')).status).toBe(401)
    })
  })

  it('unfriending removes access immediately, and a pending request never grants it', async () => {
    const r = recipes.friends
    const view = () => request(app).get(`/api/recipes/${r.id}`).set('x-user', 'friend')
    expect((await view()).status).toBe(200)
    await setFriendship('vm-h2', 'vm-h1', null)
    try {
      expect((await view()).status).toBe(404)
      expect((await request(app).post(`/api/recipes/${r.id}/copy`).set('x-user', 'friend').send({})).status).toBe(403)
      expect((await request(app).get('/api/friends/vm-h1/recipes').set('x-user', 'friend')).status).toBe(404)
      await setFriendship('vm-h2', 'vm-h1', 'pending')
      expect((await view()).status).toBe(404)
    } finally {
      await setFriendship('vm-h2', 'vm-h1', 'accepted')
    }
    expect((await view()).status).toBe(200)
  })

  it('friend access follows the owner\'s CURRENT household, and a stale recipes.household_id gives nothing', async () => {
    // ex wrote these as a vm-h1 member (household_id is still vm-h1) and has since left
    const own = await makeRecipe('friends', { userId: 'vm-ex', householdId: 'vm-h1', tags: ['vmstale'] })
    const priv = await makeRecipe('household', { userId: 'vm-ex', householdId: 'vm-h1', tags: ['vmstale'] })
    // ex has left vm-h1: the housemate no longer has any rights through the stale household_id...
    for (const a of ['mate', 'owner']) {
      expect((await request(app).get(`/api/recipes/${priv.id}`).set('x-user', a)).status).toBe(404)
      expect((await request(app).put(`/api/recipes/${priv.id}`).set('x-user', a).send({ description: 'x' })).status).toBe(403)
      expect((await request(app).delete(`/api/recipes/${priv.id}`).set('x-user', a)).status).toBe(403)
      expect(await listNames(a)).not.toContain(priv.name)
      expect(await listNames(a, { scope: 'my' })).not.toContain(priv.name)
      expect(await listNames(a, { scope: 'my' })).not.toContain(own.name)
      for (const scope of ['my', 'all']) {
        const tags = await request(app).get('/api/recipes/tags').query({ scope }).set('x-user', a)
        expect(tags.body.tags.map((t: string) => t.toLowerCase())).not.toContain('vmstale')
      }
    }
    // ...and the friend of vm-h1 no longer sees the friends-level recipe, because its owner is not in vm-h1
    expect((await request(app).get(`/api/recipes/${own.id}`).set('x-user', 'friend')).status).toBe(404)
    // ex moves into a household that IS friends with the stranger's: access follows
    await db().run(`INSERT INTO households (id, name, invite_code, created_by) VALUES ('vm-new', 'vm-new', 'vm-new-code', 'x')`)
    await db().run(`UPDATE users SET household_id = 'vm-new' WHERE id = 'vm-ex'`)
    await setFriendship('vm-h4', 'vm-new', 'accepted')
    USERS.ex.householdId = 'vm-new'
    try {
      expect((await request(app).get(`/api/recipes/${own.id}`).set('x-user', 'stranger')).status).toBe(200)
      expect((await request(app).get(`/api/recipes/${priv.id}`).set('x-user', 'stranger')).status).toBe(404)
      // the ex-member's own recipes are theirs to edit again, in their new household
      expect((await request(app).put(`/api/recipes/${priv.id}`).set('x-user', 'ex').send({ description: 'mine' })).status).toBe(200)
    } finally {
      delete USERS.ex.householdId
      await db().run(`UPDATE users SET household_id = NULL WHERE id = 'vm-ex'`)
      await db().run(`DELETE FROM household_friendships WHERE id LIKE 'vm-f-%vm-new%'`)
    }
  })

  describe('friend link teaser signal (?f=)', () => {
    const codeOf = async (h: string) => (await db().get('SELECT friend_code FROM households WHERE id = $1', [h])).friend_code
    const get = (id: string, actor: Actor, f?: string) =>
      as(request(app).get(`/api/recipes/${id}`), actor).query(f === undefined ? {} : { f })
    const SIGNAL = { error: { message: 'Recipe not found', code: 'FRIEND_SHARED' } }
    const PLAIN = { error: { message: 'Recipe not found' } }
    const NOT_VIEWERS: Actor[] = ['pending', 'ex', 'stranger', 'anonymous']

    it.each(NOT_VIEWERS)('Friends recipe + owner household code: %s gets the signal and no recipe content', async (actor) => {
      const res = await get(recipes.friends.id, actor, await codeOf('vm-h1'))
      expect(res.status).toBe(404)
      expect(res.body).toEqual(SIGNAL)
      expect(JSON.stringify(res.body)).not.toContain(recipes.friends.name)
    })

    it('a friend code never grants access: the signal is only an error body', async () => {
      const res = await get(recipes.friends.id, 'stranger', await codeOf('vm-h1'))
      expect(res.body.recipe).toBeUndefined()
    })

    it.each(NOT_VIEWERS)("Friends recipe + another household's code: %s gets the plain not-found", async (actor) => {
      const res = await get(recipes.friends.id, actor, await codeOf('vm-h2'))
      expect(res.status).toBe(404)
      expect(res.body).toEqual(PLAIN)
    })

    it('Friends recipe + invalid code gets the plain not-found', async () => {
      const res = await get(recipes.friends.id, 'anonymous', 'no-such-code')
      expect(res.status).toBe(404)
      expect(res.body).toEqual(PLAIN)
    })

    it.each(NOT_VIEWERS)('Private recipe + owner household code: %s gets the plain not-found', async (actor) => {
      const res = await get(recipes.household.id, actor, await codeOf('vm-h1'))
      expect(res.status).toBe(404)
      expect(res.body).toEqual(PLAIN)
    })

    it('missing id + a valid code gets the plain not-found', async () => {
      const res = await get('does-not-exist', 'anonymous', await codeOf('vm-h1'))
      expect(res.status).toBe(404)
      expect(res.body).toEqual(PLAIN)
    })

    it('Private, missing, wrong-code and no-code answers are identical (status and body)', async () => {
      const code = await codeOf('vm-h1')
      const answers = [
        await get(recipes.household.id, 'anonymous', code),
        await get(recipes.household.id, 'stranger'),
        await get('does-not-exist', 'anonymous', code),
        await get('does-not-exist', 'stranger'),
        await get(recipes.friends.id, 'anonymous', await codeOf('vm-h2')),
        await get(recipes.friends.id, 'anonymous', 'bad'),
        await get(recipes.friends.id, 'anonymous')
      ]
      for (const a of answers) {
        expect(a.status).toBe(404)
        expect(a.body).toEqual(answers[0].body)
      }
    })

    it('viewers who can see the recipe get it, with or without the code', async () => {
      const res = await get(recipes.friends.id, 'friend', await codeOf('vm-h1'))
      expect(res.status).toBe(200)
      expect(res.body.recipe.id).toBe(recipes.friends.id)
    })

    it("ex-member owner: only the owner's CURRENT household code gives the signal", async () => {
      await db().run(`UPDATE users SET household_id = 'vm-h2' WHERE id = 'vm-owner'`)
      try {
        const r = await makeRecipe('friends')
        expect((await get(r.id, 'anonymous', await codeOf('vm-h2'))).body).toEqual(SIGNAL)
        const old = await get(r.id, 'anonymous', await codeOf('vm-h1'))
        expect(old.status).toBe(404)
        expect(old.body).toEqual(PLAIN)
      } finally {
        await db().run(`UPDATE users SET household_id = 'vm-h1' WHERE id = 'vm-owner'`)
      }
    })
  })

  describe('writing visibility', () => {
    const body = (over: any = {}) => ({
      name: `VisMatrix write ${Math.random().toString(36).slice(2, 8)}`, description: 'd',
      ingredients: ['1 cup flour'], instructions: ['mix'], language: 'en', ...over
    })

    it('defaults to friends, accepts the three values, rejects anything else', async () => {
      const dflt = await request(app).post('/api/recipes').set('x-user', 'owner').send(body())
      expect(dflt.status).toBe(201)
      expect(dflt.body.recipe.visibility).toBe('friends')
      expect(dflt.body.recipe.isPublic).toBeUndefined()
      for (const v of VIS) {
        const res = await request(app).post('/api/recipes').set('x-user', 'owner').send(body({ visibility: v }))
        expect(res.body.recipe.visibility).toBe(v)
      }
      for (const bad of ['private', 'PUBLIC', true, 1, null]) {
        expect((await request(app).post('/api/recipes').set('x-user', 'owner').send(body({ visibility: bad }))).status).toBe(400)
      }
      // the old field is gone: it neither sets nor is returned
      const old = await request(app).post('/api/recipes').set('x-user', 'owner').send(body({ isPublic: true }))
      expect(old.body.recipe.visibility).toBe('friends')
    })

    it('update changes visibility and validates it', async () => {
      const r = await makeRecipe('household')
      const up = await request(app).put(`/api/recipes/${r.id}`).set('x-user', 'owner').send({ visibility: 'public' })
      expect(up.status).toBe(200)
      expect(up.body.recipe.visibility).toBe('public')
      expect((await request(app).put(`/api/recipes/${r.id}`).set('x-user', 'owner').send({ visibility: 'everyone' })).status).toBe(400)
      expect((await db().get('SELECT visibility FROM recipes WHERE id = $1', [r.id])).visibility).toBe('public')
    })

    it('a public recipe whose name is already public falls back to friends, not private', async () => {
      const first = await request(app).post('/api/recipes').set('x-user', 'owner').send(body({ name: 'VisMatrix dup name', visibility: 'public' }))
      expect(first.body.recipe.visibility).toBe('public')
      const second = await request(app).post('/api/recipes').set('x-user', 'mate').send(body({ name: 'VisMatrix dup name', visibility: 'public' }))
      expect(second.body.recipe.visibility).toBe('friends')
    })

    it('the visibility query filter narrows a listing', async () => {
      const res = await request(app).get('/api/recipes').set('x-user', 'owner').query({ scope: 'my', visibility: 'friends' })
      expect(res.body.recipes.length).toBeGreaterThan(0)
      expect(res.body.recipes.every((r: any) => r.visibility === 'friends')).toBe(true)
    })
  })

  describe('bug: a recipe on a shopping list cannot be deleted', () => {
    const addItem = (id: string, user: string, recipeId: string) =>
      db().run(
        `INSERT INTO shopping_lists (id, user_id, household_id, ingredient, recipe_id, recipe_name)
         VALUES ($1, $2, NULL, 'flour', $3, 'Some recipe')`, [id, user, recipeId])

    it('deleting works, and the other household\'s items stay, minus the link', async () => {
      const r = await makeRecipe('public')
      await addItem('vm-item-1', 'vm-friend', r.id)
      await addItem('vm-item-2', 'vm-owner', r.id)
      const res = await request(app).delete(`/api/recipes/${r.id}`).set('x-user', 'owner')
      expect(res.status).toBe(204)
      const items = await db().all(`SELECT id, ingredient, recipe_id, recipe_name FROM shopping_lists WHERE id IN ('vm-item-1','vm-item-2') ORDER BY id`)
      expect(items).toEqual([
        { id: 'vm-item-1', ingredient: 'flour', recipe_id: null, recipe_name: 'Some recipe' },
        { id: 'vm-item-2', ingredient: 'flour', recipe_id: null, recipe_name: 'Some recipe' }
      ])
      // still usable: it can be ticked off like any item
      await db().run(`UPDATE shopping_lists SET is_completed = true WHERE id = 'vm-item-1'`)
    })

    it('startup repairs an old foreign key without ON DELETE, so the fix reaches existing databases', async () => {
      await db().run('ALTER TABLE shopping_lists DROP CONSTRAINT shopping_lists_recipe_id_fkey')
      await db().run('ALTER TABLE shopping_lists ADD CONSTRAINT shopping_lists_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES recipes(id)')
      const r = await makeRecipe('friends')
      await addItem('vm-item-3', 'vm-friend', r.id)
      expect((await request(app).delete(`/api/recipes/${r.id}`).set('x-user', 'owner')).status).toBe(500) // the old behaviour
      await (db() as any).createTables() // what a restart does
      expect((await request(app).delete(`/api/recipes/${r.id}`).set('x-user', 'owner')).status).toBe(204)
      expect((await db().get(`SELECT recipe_id FROM shopping_lists WHERE id = 'vm-item-3'`)).recipe_id).toBeNull()
    })
  })

  describe('bug: Edit and Delete disappear after a tag change or AI enhance', () => {
    it('update and enhance responses are built for the editor', async () => {
      const r = await makeRecipe('friends')
      for (const actor of ['owner', 'mate']) {
        const tagged = await request(app).put(`/api/recipes/${r.id}`).set('x-user', actor).send({ tags: ['one', 'two'] })
        expect(tagged.status).toBe(200)
        expect(tagged.body.recipe.canEdit).toBe(true)
        expect(tagged.body.recipe.shareToken).toBeTruthy()
        const enhanced = await request(app).post(`/api/recipes/${r.id}/enhance?force=true`).set('x-user', actor)
        expect(enhanced.status).toBe(200)
        expect(enhanced.body.recipe.canEdit).toBe(true)
        expect(enhanced.body.recipe.shareToken).toBeTruthy()
        // "already has notes" answers with the same shape
        const again = await request(app).post(`/api/recipes/${r.id}/enhance`).set('x-user', actor)
        expect(again.body.recipe.canEdit).toBe(true)
      }
    })

    it('create and copy responses are built for the creator too', async () => {
      const created = await request(app).post('/api/recipes').set('x-user', 'owner').send({
        name: 'VisMatrix created', description: 'd', ingredients: ['1 cup flour'], instructions: ['mix'], language: 'en'
      })
      expect(created.body.recipe.canEdit).toBe(true)
      expect(created.body.recipe.shareToken).toBeTruthy()
      const copy = await request(app).post(`/api/recipes/${recipes.public.id}/copy`).set('x-user', 'stranger').send({})
      expect(copy.body.recipe.canEdit).toBe(true)
    })
  })

  describe('bug: raw import text and notes reach everyone who can view a recipe', () => {
    const RAW = ['originalScrapedData', 'originalTextInput', 'importAdditionalContext']

    it.each(ACTORS)('detail view: %s', async (actor) => {
      const r = recipes.public // visible to all, so only the editing right differs
      const query = actor === 'tokenHolder' ? `?s=${await token(r.id)}` : ''
      const res = await as(request(app).get(`/api/recipes/${r.id}${query}`), actor)
      expect(res.status).toBe(200)
      for (const f of RAW) {
        if (CAN_EDIT.includes(actor)) expect(res.body.recipe[f]).toBeTruthy()
        else expect(res.body.recipe).not.toHaveProperty(f)
      }
      const text = JSON.stringify(res.body)
      if (!CAN_EDIT.includes(actor)) {
        expect(text).not.toContain('personal note')
        expect(text).not.toContain('raw text')
      }
    })

    it('listings (full records too) never include raw data for non-editors', async () => {
      const res = await request(app).get('/api/recipes').query({ scope: 'public' })
      expect(JSON.stringify(res.body)).not.toContain('personal note')
      const mine = await request(app).get('/api/recipes').query({ scope: 'my' }).set('x-user', 'owner')
      expect(JSON.stringify(mine.body)).toContain('personal note')
    })
  })

  describe('migration 20261219_06_recipe_visibility.sql', () => {
    const migration = readFileSync(join(__dirname, '../../migrations/20261219_06_recipe_visibility.sql'), 'utf8')

    // Runs in a scratch schema inside the test database, built like the schema from before this phase
    // (is_public, FK without ON DELETE), so the real tables are never touched. The asserts raise on failure.
    // One simple-query message is one implicit transaction: an error rolls back all of it, including the SET.
    const script = (body: string) => `
      DROP SCHEMA IF EXISTS vm_scratch CASCADE;
      CREATE SCHEMA vm_scratch;
      SET search_path = vm_scratch;
      CREATE TABLE recipes (id TEXT PRIMARY KEY, name TEXT, created_at TIMESTAMP DEFAULT now(), is_public BOOLEAN DEFAULT true);
      CREATE INDEX idx_recipes_is_public ON recipes(is_public);
      CREATE INDEX idx_recipes_public_created ON recipes (is_public, id);
      CREATE TABLE shopping_lists (id TEXT PRIMARY KEY, recipe_id TEXT, FOREIGN KEY (recipe_id) REFERENCES recipes(id));
      INSERT INTO recipes (id, name, is_public) VALUES ('pub', 'a', true), ('priv', 'b', false), ('nul', 'c', NULL);
      INSERT INTO recipes (id, name) VALUES ('dflt', 'd');
      INSERT INTO shopping_lists VALUES ('s1', 'pub');
      ${body}
      RESET search_path;
    `
    const check = (sql: string) => `DO $$ BEGIN IF NOT (${sql}) THEN RAISE EXCEPTION 'check failed: ${sql.replace(/'/g, "''").replace(/%/g, '%%')}'; END IF; END $$;`
    const vis = (id: string) => `(SELECT visibility FROM vm_scratch.recipes WHERE id = '${id}')`

    afterEach(async () => {
      await db().run('DROP SCHEMA IF EXISTS vm_scratch CASCADE')
    })

    it('converts existing rows (true -> public, false/NULL -> household), drops is_public, and survives a second run', async () => {
      await db().query(script(`
        ${migration}
        ${check(`${vis('pub')} = 'public' AND ${vis('priv')} = 'household' AND ${vis('nul')} = 'household' AND ${vis('dflt')} = 'public'`)}
        ${check(`NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'vm_scratch' AND table_name = 'recipes' AND column_name = 'is_public')`)}
        -- rows written after the migration, then the migration/restart again: nothing is reset or lost
        INSERT INTO recipes (id, name, visibility) VALUES ('new-f', 'e', 'friends'), ('new-p', 'f', 'public');
        UPDATE recipes SET visibility = 'friends' WHERE id = 'priv';
        ${migration}
        ${migration}
        ${check(`${vis('new-f')} = 'friends' AND ${vis('new-p')} = 'public' AND ${vis('priv')} = 'friends' AND ${vis('pub')} = 'public'`)}
        ${check(`(SELECT count(*) FROM vm_scratch.recipes) = 6`)}
        -- the shopping list FK now clears the link instead of blocking the delete
        DELETE FROM recipes WHERE id = 'pub';
        ${check(`(SELECT recipe_id FROM vm_scratch.shopping_lists WHERE id = 's1') IS NULL`)}
        -- new rows default to friends and the CHECK rejects other values
        INSERT INTO recipes (id, name) VALUES ('dflt2', 'g');
        ${check(`${vis('dflt2')} = 'friends'`)}
        ${check(`(SELECT column_default FROM information_schema.columns WHERE table_schema = 'vm_scratch' AND table_name = 'recipes' AND column_name = 'visibility') LIKE '%friends%'`)}
      `))
      await expect(db().query(script(`${migration} INSERT INTO recipes (id, name, visibility) VALUES ('bad', 'x', 'everyone');`)))
        .rejects.toThrow(/recipes_visibility_check/)
    })

    it('the real tables have the same shape: visibility NOT NULL with a check, no is_public, FK ON DELETE SET NULL', async () => {
      const cols = await db().all(`SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'recipes' AND column_name IN ('visibility','is_public')`)
      expect(cols).toEqual([{ column_name: 'visibility', is_nullable: 'NO' }])
      const fk = await db().get(`SELECT confdeltype FROM pg_constraint WHERE conrelid = 'shopping_lists'::regclass AND contype = 'f' AND confrelid = 'recipes'::regclass`)
      expect(fk.confdeltype).toBe('n')
    })
  })
})

async function token(recipeId: string): Promise<string> {
  return (await db().get('SELECT share_token FROM recipes WHERE id = $1', [recipeId])).share_token
}

describe('migration 20261218_01_add_recipe_list_indexes.sql', () => {
  const migration = readFileSync(join(__dirname, '../../migrations/20261218_01_add_recipe_list_indexes.sql'), 'utf8')
  const run = (columns: string) => `
    DROP SCHEMA IF EXISTS vi_scratch CASCADE;
    CREATE SCHEMA vi_scratch;
    SET search_path = vi_scratch;
    CREATE TABLE recipes (id TEXT PRIMARY KEY, user_id TEXT, household_id TEXT, created_at TIMESTAMP DEFAULT now()${columns});
    ${migration}
    ${migration}
    RESET search_path;
  `

  afterEach(async () => {
    await db().run('DROP SCHEMA IF EXISTS vi_scratch CASCADE')
  })

  it('runs on a database that no longer has is_public (never recorded as applied), and twice', async () => {
    await expect(db().query(run(''))).resolves.toBeDefined()
  })

  it('still runs on a database that has is_public', async () => {
    await expect(db().query(run(', is_public BOOLEAN DEFAULT true'))).resolves.toBeDefined()
  })
})
