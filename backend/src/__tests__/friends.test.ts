// @ts-nocheck
import request from 'supertest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { app } from '../index'
import { PostgreSQLDatabase } from '../models/database-pg'
import { recipeModel } from '../models/recipeModel'
import { householdModel } from '../models/householdModel'
import { friendshipModel } from '../models/friendshipModel'

const db = () => PostgreSQLDatabase.getInstance()
const EMAIL = (k: string) => `fr-${k}@example.com`
const KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']

async function cleanup() {
  const emails = KEYS.map(EMAIL)
  const hs = await db().all('SELECT DISTINCT household_id FROM users WHERE email = ANY($1) AND household_id IS NOT NULL', [emails])
  await db().run('DELETE FROM recipes WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1))', [emails])
  await db().run('DELETE FROM shopping_lists WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1))', [emails])
  await db().run('DELETE FROM users WHERE email = ANY($1)', [emails])
  await db().run('DELETE FROM households WHERE id = ANY($1) OR name LIKE $2', [hs.map(h => h.household_id), 'Frtest %'])
}

async function register(key: string, name = 'Test ' + key) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/register').send({ email: EMAIL(key), password: 'password1', displayName: name })
  expect(res.status).toBe(201)
  return { agent, user: res.body.user, key }
}

async function makeHousehold(owner: any, name: string) {
  const res = await owner.agent.post('/api/households').send({ name })
  expect(res.status).toBe(201)
  return res.body.household
}

const householdOf = async (u: any) =>
  (await db().get('SELECT household_id FROM users WHERE id = $1', [u.user.id])).household_id

// Sends a request from `from` to `to` and returns the response
const requestFriend = (from: any, to: any) =>
  from.agent.post('/api/friends/requests').send({ username: to.user.username })

async function befriend(from: any, to: any) {
  const sent = await requestFriend(from, to)
  expect(sent.status).toBe(201)
  const acc = await to.agent.post(`/api/friends/requests/${sent.body.request.id}/accept`)
  expect(acc.status).toBe(200)
}

const noPrivateFields = (body: any) => {
  const text = JSON.stringify(body)
  expect(text).not.toMatch(/@example\.com/)
  expect(text).not.toMatch(/email/i)
  expect(text).not.toMatch(/invite/i)
  expect(text).not.toMatch(/password/i)
}

describe('friendships', () => {
  beforeEach(cleanup)
  afterAll(cleanup)

  describe('authentication', () => {
    it('everything requires login except the friend link preview', async () => {
      const calls = [
        request(app).get('/api/friends'),
        request(app).post('/api/friends/requests').send({ username: 'abc' }),
        request(app).post('/api/friends/requests/x/accept'),
        request(app).post('/api/friends/requests/x/decline'),
        request(app).delete('/api/friends/some-household'),
        request(app).get('/api/friends/code'),
        request(app).post('/api/friends/link/abc'),
        request(app).get('/api/friends/suggestions'),
        request(app).get('/api/friends/some-household/recipes'),
        request(app).get('/api/users/search?q=abc')
      ]
      for (const res of await Promise.all(calls)) expect(res.status).toBe(401)
    })

    it('the friend link preview works anonymously and only shows name and usernames', async () => {
      const a = await register('a', 'Alice Secret')
      const h = await makeHousehold(a, 'Frtest Kitchen')
      const code = (await a.agent.get('/api/friends/code')).body.code

      const res = await request(app).get(`/api/friends/link/${code}`)
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        household: { name: 'Frtest Kitchen', members: [{ username: a.user.username }] },
        relationship: null
      })
      noPrivateFields(res.body)
      expect(JSON.stringify(res.body)).not.toContain('Alice Secret')
      expect(JSON.stringify(res.body)).not.toContain(h.inviteCode)

      expect((await request(app).get('/api/friends/link/doesnotexist')).status).toBe(404)
      // the invite code joins a household and must never work as a friend code
      expect((await request(app).get(`/api/friends/link/${h.inviteCode}`)).status).toBe(404)
    })

    it('production sign-in middleware lets only the link preview through anonymously', async () => {
      const a = await register('a')
      await makeHousehold(a, 'Frtest Kitchen')
      const code = (await a.agent.get('/api/friends/code')).body.code
      const prev = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'
      try {
        expect((await request(app).get(`/api/friends/link/${code}`)).status).toBe(200)
        expect((await request(app).post(`/api/friends/link/${code}`)).status).toBe(401)
        expect((await request(app).get('/api/friends')).status).toBe(401)
        expect((await request(app).get('/api/friends/code')).status).toBe(401)
        expect((await request(app).get(`/api/friends/link/${code}/extra`)).status).toBe(401)
      } finally {
        process.env.NODE_ENV = prev
      }
    })

    it('the link preview tells a signed-in viewer their relationship', async () => {
      const a = await register('a')
      const b = await register('b')
      const code = (await a.agent.get('/api/friends/code')).body.code
      const rel = async (u: any) => (await u.agent.get(`/api/friends/link/${code}`)).body.relationship
      expect(await rel(a)).toBe('own')
      expect(await rel(b)).toBe('none')
      await requestFriend(b, a)
      expect(await rel(b)).toBe('outgoing')
      expect(await rel(a)).toBe('own')
      const c = await register('c')
      await requestFriend(a, c)
      const codeC = (await c.agent.get('/api/friends/code')).body.code
      expect((await a.agent.get(`/api/friends/link/${codeC}`)).body.relationship).toBe('outgoing')
      expect((await c.agent.get(`/api/friends/link/${code}`)).body.relationship).toBe('incoming')
    })
  })

  describe('request lifecycle', () => {
    it('request, accept: both directions see each other, with display names for friends only', async () => {
      const a = await register('a', 'Alice Real')
      const b = await register('b', 'Bob Real')
      await makeHousehold(a, 'Frtest A Kitchen')
      await makeHousehold(b, 'Frtest B Kitchen')

      const sent = await a.agent.post('/api/friends/requests').send({ username: '@' + b.user.username.toUpperCase() })
      expect(sent.status).toBe(201)
      expect(sent.body.request.status).toBe('pending')

      // Receiver sees the sender's household name and @username; sender sees usernames only
      const bList = (await b.agent.get('/api/friends')).body
      expect(bList.friends).toEqual([])
      expect(bList.outgoing).toEqual([])
      expect(bList.incoming).toEqual([{
        id: sent.body.request.id, householdName: 'Frtest A Kitchen', username: a.user.username, createdAt: expect.any(String)
      }])
      noPrivateFields(bList)
      expect(JSON.stringify(bList)).not.toContain('Alice Real')

      const aPending = (await a.agent.get('/api/friends')).body
      expect(aPending.outgoing).toEqual([{
        id: sent.body.request.id, members: [{ username: b.user.username }], createdAt: expect.any(String)
      }])
      expect(JSON.stringify(aPending)).not.toContain('Frtest B Kitchen')
      expect(JSON.stringify(aPending)).not.toContain('Bob Real')
      noPrivateFields(aPending)

      expect((await b.agent.post(`/api/friends/requests/${sent.body.request.id}/accept`)).status).toBe(200)

      const aList = (await a.agent.get('/api/friends')).body
      const bList2 = (await b.agent.get('/api/friends')).body
      expect(aList.incoming).toEqual([]); expect(aList.outgoing).toEqual([])
      expect(aList.friends).toEqual([{
        id: sent.body.request.id, householdId: await householdOf(b), householdName: 'Frtest B Kitchen',
        members: [{ username: b.user.username, displayName: 'Bob Real' }], since: expect.any(String)
      }])
      expect(bList2.friends[0]).toMatchObject({
        householdId: await householdOf(a), householdName: 'Frtest A Kitchen',
        members: [{ username: a.user.username, displayName: 'Alice Real' }]
      })
      noPrivateFields(aList)
      noPrivateFields(bList2)
    })

    it('lazily creates a "My kitchen" household for users without one, on both sides', async () => {
      const a = await register('a')
      const b = await register('b')
      expect(await householdOf(a)).toBeNull()
      expect(await householdOf(b)).toBeNull()
      // reading never creates one
      await a.agent.get('/api/friends')
      await a.agent.get('/api/friends/suggestions')
      await a.agent.get('/api/users/search?q=zz')
      expect(await householdOf(a)).toBeNull()

      expect((await requestFriend(a, b)).status).toBe(201)
      const ha = await householdOf(a)
      const hb = await householdOf(b)
      expect(ha).toBeTruthy(); expect(hb).toBeTruthy(); expect(ha).not.toBe(hb)
      const names = await db().all('SELECT name FROM households WHERE id = ANY($1)', [[ha, hb]])
      expect(names.map(n => n.name)).toEqual(['My kitchen', 'My kitchen'])
      // the user is now a member (session user reflects it)
      expect((await a.agent.get('/api/households/current')).body.household.id).toBe(ha)
    })

    it('rejects unknown, self, own-household, empty and malformed usernames', async () => {
      const a = await register('a')
      const b = await register('b')
      const house = await makeHousehold(a, 'Frtest A')
      await db().run('UPDATE users SET household_id = $1 WHERE id = $2', [house.id, b.user.id])

      expect((await a.agent.post('/api/friends/requests').send({ username: 'no-such-user-xyz' })).status).toBe(404)
      const self = await a.agent.post('/api/friends/requests').send({ username: a.user.username })
      expect(self.status).toBe(400)
      expect((await requestFriend(a, b)).status).toBe(400) // same household
      expect((await a.agent.post('/api/friends/requests').send({})).status).toBe(400)
      expect((await a.agent.post('/api/friends/requests').send({ username: '  ' })).status).toBe(400)
      expect((await a.agent.post('/api/friends/requests').send({ username: 42 })).status).toBe(400)
      expect((await a.agent.post('/api/friends/requests').send({ username: { $ne: 1 } })).status).toBe(400)
      const rows = await db().get('SELECT count(*)::int AS n FROM household_friendships WHERE household_a = $1 OR household_b = $1', [house.id])
      expect(rows.n).toBe(0)
    })

    it('rejects duplicates, already friends, and a request when they already requested you', async () => {
      const a = await register('a')
      const b = await register('b')
      expect((await requestFriend(a, b)).status).toBe(201)
      const dup = await requestFriend(a, b)
      expect(dup.status).toBe(409)
      expect(dup.body.error.message).toMatch(/already sent a friend request/i)

      const reverse = await requestFriend(b, a)
      expect(reverse.status).toBe(409)
      expect(reverse.body.error.message).toMatch(/already sent you a request.*Friends tab/i)

      const id = (await b.agent.get('/api/friends')).body.incoming[0].id
      await b.agent.post(`/api/friends/requests/${id}/accept`)
      for (const [x, y] of [[a, b], [b, a]]) {
        const res = await requestFriend(x, y)
        expect(res.status).toBe(409)
        expect(res.body.error.message).toMatch(/already friends/i)
      }
      const n = await db().get('SELECT count(*)::int AS n FROM household_friendships')
      expect(n.n).toBe(1)
    })

    it('crossed simultaneous requests make exactly one pending row', async () => {
      const a = await register('a')
      const b = await register('b')
      // households exist up front so this tests the pair constraint rather than lazy creation
      await makeHousehold(a, 'Frtest A')
      await makeHousehold(b, 'Frtest B')
      const [r1, r2] = await Promise.all([requestFriend(a, b), requestFriend(b, a)])
      expect([r1.status, r2.status].sort()).toEqual([201, 409])
      const rows = await db().all('SELECT * FROM household_friendships')
      expect(rows).toHaveLength(1)
      expect(rows[0].status).toBe('pending')
      expect(rows[0].household_a < rows[0].household_b).toBe(true)
    })

    it('simultaneous identical requests and lazy household creation do not duplicate anything', async () => {
      const a = await register('a')
      const b = await register('b')
      const results = await Promise.all([requestFriend(a, b), requestFriend(a, b), requestFriend(a, b)])
      expect(results.map(r => r.status).sort()).toEqual([201, 409, 409])
      expect((await db().all('SELECT * FROM household_friendships'))).toHaveLength(1)
      const count = await db().get(
        `SELECT count(*)::int AS n FROM households WHERE created_by = ANY($1)`, [[a.user.id, b.user.id]])
      expect(count.n).toBe(2)
    })

    it('only the receiving household can accept', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      const sent = await requestFriend(a, b)
      const id = sent.body.request.id
      const accept = (u: any, rid = id) => u.agent.post(`/api/friends/requests/${rid}/accept`)

      expect((await accept(a)).status).toBe(403) // sender can't accept their own request
      expect((await accept(c)).status).toBe(404) // outsider can't tell it exists
      expect((await accept(c, 'no-such-id')).status).toBe(404)
      expect((await db().get('SELECT status FROM household_friendships WHERE id = $1', [id])).status).toBe('pending')

      expect((await accept(b)).status).toBe(200)
      expect((await accept(b)).status).toBe(409) // already accepted
      expect((await accept(a)).status).toBe(409)
    })

    it('decline by the receiver and cancel by the sender delete the row, outsiders cannot', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      const decline = (u: any, rid: string) => u.agent.post(`/api/friends/requests/${rid}/decline`)

      let id = (await requestFriend(a, b)).body.request.id
      expect((await decline(c, id)).status).toBe(404)
      expect((await decline(b, id)).status).toBe(200)
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(0)
      expect((await decline(b, id)).status).toBe(404)

      id = (await requestFriend(a, b)).body.request.id
      expect((await decline(a, id)).status).toBe(200) // cancel
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(0)

      // after a decline either side can ask again
      expect((await requestFriend(b, a)).status).toBe(201)
    })

    it('decline cannot be used to unfriend an accepted friendship', async () => {
      const a = await register('a')
      const b = await register('b')
      await befriend(a, b)
      const id = (await db().get('SELECT id FROM household_friendships')).id
      expect((await a.agent.post(`/api/friends/requests/${id}/decline`)).status).toBe(404)
      expect((await b.agent.post(`/api/friends/requests/${id}/decline`)).status).toBe(404)
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(1)
    })

    it('unfriend works from either side and only for real friends', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      await befriend(a, b)
      const ha = await householdOf(a)
      const hb = await householdOf(b)

      expect((await a.agent.delete(`/api/friends/${hb}`)).status).toBe(200)
      expect((await a.agent.delete(`/api/friends/${hb}`)).status).toBe(404)
      expect((await a.agent.get('/api/friends')).body.friends).toEqual([])
      expect((await b.agent.get('/api/friends')).body.friends).toEqual([])

      await befriend(b, a)
      expect((await b.agent.delete(`/api/friends/${ha}`)).status).toBe(200)

      // an outsider can't remove a friendship by guessing household ids, and pending is not unfriendable
      await befriend(a, b)
      await c.agent.get('/api/friends/code')
      expect((await c.agent.delete(`/api/friends/${ha}`)).status).toBe(404)
      expect((await c.agent.delete(`/api/friends/${hb}`)).status).toBe(404)
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(1)
      await requestFriend(a, c)
      expect((await a.agent.delete(`/api/friends/${await householdOf(c)}`)).status).toBe(404)
    })

    it('any member of a household can accept and unfriend for it', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      const house = await makeHousehold(b, 'Frtest B')
      await db().run('UPDATE users SET household_id = $1 WHERE id = $2', [house.id, c.user.id])

      const id = (await requestFriend(a, b)).body.request.id
      expect((await c.agent.get('/api/friends')).body.incoming).toHaveLength(1)
      expect((await c.agent.post(`/api/friends/requests/${id}/accept`)).status).toBe(200)
      expect((await b.agent.get('/api/friends')).body.friends).toHaveLength(1)
      expect((await c.agent.delete(`/api/friends/${await householdOf(a)}`)).status).toBe(200)
      expect((await b.agent.get('/api/friends')).body.friends).toEqual([])
    })

    it('stores the pair in a fixed order and the database refuses a reversed or self pair', async () => {
      const a = await register('a')
      const b = await register('b')
      await requestFriend(a, b)
      const row = await db().get('SELECT * FROM household_friendships')
      expect(row.household_a < row.household_b).toBe(true)
      const bad = (x: string, y: string, who = x) => db().run(
        `INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household)
         VALUES ('bad-row', $1, $2, 'pending', $3)`, [x, y, who])
      await expect(bad(row.household_b, row.household_a)).rejects.toBeTruthy()
      await expect(bad(row.household_a, row.household_a)).rejects.toBeTruthy()
      await expect(bad(row.household_a, row.household_b, 'some-third-household')).rejects.toBeTruthy()
    })
  })

  describe('friend links', () => {
    it('returns a stable code that differs from the invite code, and a link', async () => {
      const a = await register('a')
      const house = await makeHousehold(a, 'Frtest A')
      const r1 = await a.agent.get('/api/friends/code')
      expect(r1.status).toBe(200)
      expect(Object.keys(r1.body).sort()).toEqual(['code', 'link'])
      expect(r1.body.code).toMatch(/^[a-f0-9]{20}$/)
      expect(r1.body.code).not.toBe(house.inviteCode)
      expect(r1.body.link).toMatch(new RegExp(`/f/${r1.body.code}$`))
      expect((await a.agent.get('/api/friends/code')).body.code).toBe(r1.body.code)
      // regenerating the invite code leaves the friend code alone
      await a.agent.post('/api/households/regenerate-invite')
      expect((await a.agent.get('/api/friends/code')).body.code).toBe(r1.body.code)
    })

    it('different households get different codes; user without household gets one on first use', async () => {
      const a = await register('a')
      const b = await register('b')
      expect(await householdOf(a)).toBeNull()
      const ca = (await a.agent.get('/api/friends/code')).body.code
      const cb = (await b.agent.get('/api/friends/code')).body.code
      expect(ca).not.toBe(cb)
      expect(await householdOf(a)).toBeTruthy()
    })

    it('opening a link makes an instant friendship on both sides', async () => {
      const a = await register('a', 'Alice Real')
      const b = await register('b', 'Bob Real')
      await makeHousehold(a, 'Frtest A Kitchen')
      const code = (await a.agent.get('/api/friends/code')).body.code

      const res = await b.agent.post(`/api/friends/link/${code}`)
      expect(res.status).toBe(201)
      expect(res.body.friend).toEqual({
        householdId: await householdOf(a), householdName: 'Frtest A Kitchen', members: [{ username: a.user.username }]
      })
      noPrivateFields(res.body)

      expect((await a.agent.get('/api/friends')).body.friends).toHaveLength(1)
      expect((await b.agent.get('/api/friends')).body.friends).toHaveLength(1)
      expect((await db().get('SELECT status, requested_by_household FROM household_friendships'))).toMatchObject({
        status: 'accepted', requested_by_household: await householdOf(b)
      })
    })

    it('rejects own link, repeated link, unknown and malformed codes', async () => {
      const a = await register('a')
      const b = await register('b')
      const code = (await a.agent.get('/api/friends/code')).body.code
      expect((await a.agent.post(`/api/friends/link/${code}`)).status).toBe(400)
      expect((await b.agent.post(`/api/friends/link/${code}`)).status).toBe(201)
      expect((await b.agent.post(`/api/friends/link/${code}`)).status).toBe(409)
      expect((await a.agent.post(`/api/friends/link/${await friendCodeOf(b)}`)).status).toBe(409)
      expect((await b.agent.post('/api/friends/link/nope')).status).toBe(404)
      expect((await b.agent.post('/api/friends/link/%27%20OR%201=1')).status).toBe(404)
      expect((await b.agent.post(`/api/friends/link/${code.toUpperCase()}`)).status).toBe(409) // codes ignore case
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(1)
    })

    async function friendCodeOf(u: any) {
      return (await u.agent.get('/api/friends/code')).body.code
    }

    it('a link settles a pending request in either direction', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      await requestFriend(a, b)
      expect((await b.agent.post(`/api/friends/link/${await friendCodeOf(a)}`)).status).toBe(201)
      expect((await db().all('SELECT status FROM household_friendships')).map(r => r.status)).toEqual(['accepted'])

      await requestFriend(a, c)
      expect((await a.agent.post(`/api/friends/link/${await friendCodeOf(c)}`)).status).toBe(201)
      expect((await db().all('SELECT status FROM household_friendships')).map(r => r.status)).toEqual(['accepted', 'accepted'])
    })

    it('simultaneous link use by both sides makes one friendship', async () => {
      const a = await register('a')
      const b = await register('b')
      const [ca, cb] = [await friendCodeOf(a), await friendCodeOf(b)]
      const results = await Promise.all([a.agent.post(`/api/friends/link/${cb}`), b.agent.post(`/api/friends/link/${ca}`)])
      expect(results.map(r => r.status).sort()).toEqual([201, 409])
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(1)
    })

    it('the sender of a pending request still cannot accept it', async () => {
      const a = await register('a')
      const b = await register('b')
      await requestFriend(a, b)
      const id = (await db().get('SELECT id FROM household_friendships')).id
      expect((await a.agent.post(`/api/friends/requests/${id}/accept`)).status).toBe(403)
    })
  })

  describe('search', () => {
    it('matches usernames by prefix, case-insensitively, only for 2+ characters', async () => {
      const a = await register('a')
      const b = await register('b')
      await db().run('UPDATE users SET username = $1 WHERE id = $2', ['frsearch-bravo', b.user.id])
      const search = async (q: string) => (await a.agent.get('/api/users/search').query({ q })).body
      expect(await search('frsearch-b')).toEqual({ results: [{ username: 'frsearch-bravo', status: 'none' }] })
      expect((await search('FRSEARCH-B')).results).toHaveLength(1)
      expect((await search('@frsearch')).results).toHaveLength(1)
      expect((await search('ravo')).results).toEqual([]) // prefix only
      expect((await search('f')).results).toEqual([])
      expect((await search('')).results).toEqual([])
      expect((await a.agent.get('/api/users/search')).body).toEqual({ results: [] })
      expect((await search('x'.repeat(200))).results).toEqual([])
    })

    it('treats wildcards as literal characters', async () => {
      const a = await register('a')
      await register('b')
      for (const q of ['%%', '__', '%a', '\\\\', 'a%']) {
        const res = await a.agent.get('/api/users/search').query({ q })
        expect(res.status).toBe(200)
        expect(res.body.results).toEqual([])
      }
    })

    it('does not accept non-string queries', async () => {
      const a = await register('a')
      const res = await a.agent.get('/api/users/search?q[]=ab&q[]=cd')
      expect(res.status).toBe(200)
      expect(res.body.results).toEqual([])
    })

    it('excludes me, my household and friends; shows pending status; never leaks private data', async () => {
      const [a, b, c, d, e] = [await register('a'), await register('b'), await register('c'), await register('d'), await register('e')]
      for (const [u, n] of [[a, 'frs-a'], [b, 'frs-b'], [c, 'frs-c'], [d, 'frs-d'], [e, 'frs-e']] as any) {
        await db().run('UPDATE users SET username = $1 WHERE id = $2', [n, u.user.id])
        u.user.username = n
      }
      const house = await makeHousehold(a, 'Frtest A')
      await db().run('UPDATE users SET household_id = $1 WHERE id = $2', [house.id, b.user.id]) // housemate
      await befriend(a, c)
      await requestFriend(a, d) // outgoing
      await requestFriend(e, a) // incoming

      const res = await a.agent.get('/api/users/search').query({ q: 'frs-' })
      expect(res.status).toBe(200)
      const byName = Object.fromEntries(res.body.results.map(r => [r.username, r]))
      expect(Object.keys(byName).sort()).toEqual(['frs-d', 'frs-e'])
      expect(byName['frs-d']).toEqual({ username: 'frs-d', status: 'outgoing', requestId: expect.any(String) })
      expect(byName['frs-e']).toEqual({ username: 'frs-e', status: 'incoming', requestId: expect.any(String) })
      noPrivateFields(res.body)

      // the incoming requestId is usable for accept
      expect((await a.agent.post(`/api/friends/requests/${byName['frs-e'].requestId}/accept`)).status).toBe(200)
    })

    it('returns at most 10 results', async () => {
      const a = await register('a')
      for (let i = 0; i < 12; i++) {
        await db().run(
          `INSERT INTO users (id, email, password_hash, display_name, username) VALUES ($1, $2, 'x', 'X', $3)`,
          [`fr-many-${i}`, `fr-many-${i}@example.com`, `frmany-${String(i).padStart(2, '0')}`])
      }
      try {
        const res = await a.agent.get('/api/users/search').query({ q: 'frmany' })
        expect(res.body.results).toHaveLength(10)
        expect(res.body.results[0].username).toBe('frmany-00')
        expect(Object.keys(res.body.results[0]).sort()).toEqual(['status', 'username'])
      } finally {
        await db().run(`DELETE FROM users WHERE id LIKE 'fr-many-%'`)
      }
    })
  })

  describe('suggestions', () => {
    it('lists friends of friends only, excluding friends, pending and self, max 5', async () => {
      const a = await register('a')
      const b = await register('b') // my friend
      const c = await register('c') // friend of b: suggested
      const d = await register('d') // friend of b and of me: not suggested
      const e = await register('e') // friend of b, pending with me: not suggested
      const f = await register('f') // friend of c only (friend of a friend of a friend): not suggested
      const g = await register('g') // stranger
      await befriend(a, b); await befriend(a, d)
      await befriend(b, c); await befriend(b, d); await befriend(b, e); await befriend(c, f)
      await requestFriend(a, e)
      await db().run(`UPDATE households SET name = 'Frtest B Kitchen' WHERE id = $1`, [await householdOf(b)])

      const res = await a.agent.get('/api/friends/suggestions')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        suggestions: [{ username: c.user.username, members: [{ username: c.user.username }], viaHouseholdName: expect.any(String) }]
      })
      noPrivateFields(res.body)
      expect(await (await g.agent.get('/api/friends/suggestions')).body).toEqual({ suggestions: [] })
    })

    it('caps at 5', async () => {
      const a = await register('a')
      const b = await register('b')
      await befriend(a, b)
      const hb = await householdOf(b)
      for (let i = 0; i < 7; i++) {
        const uid = `fr-sg-${i}`
        const hid = `fr-sg-h-${i}`
        await db().run(`INSERT INTO households (id, name, invite_code, created_by) VALUES ($1, 'Frtest sg', $1, $2)`, [hid, uid])
        await db().run(`INSERT INTO users (id, email, password_hash, display_name, username, household_id) VALUES ($1, $2, 'x', 'X', $3, $4)`,
          [uid, `fr-sg-${i}@example.com`, `frsg-${i}`, hid])
        const [x, y] = hb < hid ? [hb, hid] : [hid, hb]
        await db().run(`INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household) VALUES ($1, $2, $3, 'accepted', $4)`,
          [`fr-sg-f-${i}`, x, y, hb])
      }
      try {
        expect((await a.agent.get('/api/friends/suggestions')).body.suggestions).toHaveLength(5)
      } finally {
        await db().run(`DELETE FROM users WHERE id LIKE 'fr-sg-%'`)
        await db().run(`DELETE FROM households WHERE id LIKE 'fr-sg-h-%'`)
      }
    })
  })

  describe("a friend's recipes", () => {
    async function recipe(user: any, name: string, visibility: 'household' | 'friends' | 'public') {
      return recipeModel.create({
        name, description: 'd', ingredients: ['1 cup flour'], instructions: ['mix'], language: 'en',
        visibility, userId: user.user.id, householdId: visibility === 'public' ? undefined : await householdOf(user)
      })
    }

    it('friends see the household and its friends/public recipes but not private ones, strangers get 404', async () => {
      const a = await register('a')
      const b = await register('b', 'Bob Real')
      const c = await register('c')
      const mate = await register('d')
      await makeHousehold(b, 'Frtest B Kitchen')
      await db().run('UPDATE users SET household_id = $1 WHERE id = $2', [await householdOf(b), mate.user.id])
      await befriend(a, b)
      const hb = await householdOf(b)

      await recipe(b, 'Frtest B public', 'public')
      await recipe(b, 'Frtest B private', 'household')
      await recipe(mate, 'Frtest mate private', 'household')
      await recipe(mate, 'Frtest mate public', 'public')
      await recipe(mate, 'Frtest mate friends', 'friends')
      await recipe(c, 'Frtest C public', 'public')

      const res = await a.agent.get(`/api/friends/${hb}/recipes`)
      expect(res.status).toBe(200)
      expect(res.body.household).toEqual({
        id: hb, name: 'Frtest B Kitchen',
        members: expect.arrayContaining([{ username: b.user.username, displayName: 'Bob Real' }, { username: mate.user.username, displayName: expect.any(String) }])
      })
      expect(res.body.recipes.map(r => r.name).sort()).toEqual(['Frtest B public', 'Frtest mate friends', 'Frtest mate public'])
      expect(res.body.total).toBe(3)
      expect(res.body.recipes.every(r => r.canEdit === false)).toBe(true)
      noPrivateFields(res.body)

      // pagination
      const page = await a.agent.get(`/api/friends/${hb}/recipes`).query({ limit: 1, offset: 1 })
      expect(page.body.recipes).toHaveLength(1)
      expect(page.body.total).toBe(3)

      // non-friend, own household and unknown ids all look the same
      expect((await c.agent.get(`/api/friends/${hb}/recipes`)).status).toBe(404)
      expect((await b.agent.get(`/api/friends/${hb}/recipes`)).status).toBe(404)
      expect((await a.agent.get('/api/friends/nope/recipes')).status).toBe(404)
      const loner = await register('e')
      expect((await loner.agent.get(`/api/friends/${hb}/recipes`)).status).toBe(404)
    })

    it('a pending request does not open the friend page, and unfriending closes it', async () => {
      const a = await register('a')
      const b = await register('b')
      await recipe(b, 'Frtest B public', 'public')
      await requestFriend(a, b)
      const hb = await householdOf(b)
      expect((await a.agent.get(`/api/friends/${hb}/recipes`)).status).toBe(404)
      const id = (await b.agent.get('/api/friends')).body.incoming[0].id
      await b.agent.post(`/api/friends/requests/${id}/accept`)
      expect((await a.agent.get(`/api/friends/${hb}/recipes`)).status).toBe(200)
      await b.agent.delete(`/api/friends/${await householdOf(a)}`)
      expect((await a.agent.get(`/api/friends/${hb}/recipes`)).status).toBe(404)
    })

    it('a friend never gets private recipes through the existing listings or detail', async () => {
      const a = await register('a')
      const b = await register('b')
      await befriend(a, b)
      const priv = await recipe(b, 'Frtest B private', 'household')
      for (const scope of ['all', 'my']) {
        const list = await a.agent.get('/api/recipes').query({ scope })
        expect(list.body.recipes.map(r => r.name)).not.toContain('Frtest B private')
      }
      expect((await a.agent.get(`/api/recipes/${priv.id}`)).status).toBe(404)
    })
  })

  describe('household membership changes', () => {
    it('leaving loses that household\'s friends; joining gains them; last member leaving deletes friendships', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      const house = await makeHousehold(a, 'Frtest A Kitchen')
      await befriend(b, a)
      await requestFriend(c, a) // pending too

      // c joins a's household? c has a pending request to it, so use a fresh user d
      const d = await register('d')
      const join = await d.agent.post('/api/households/join').send({ inviteCode: house.inviteCode })
      expect(join.status).toBe(200)
      // joining gives d the household's friends
      const dList = (await d.agent.get('/api/friends')).body
      expect(dList.friends.map(f => f.members[0].username)).toEqual([b.user.username])
      expect(dList.incoming).toHaveLength(1)

      // d leaves: d has no friends any more, the household keeps them
      expect((await d.agent.post('/api/households/leave')).status).toBe(200)
      expect((await d.agent.get('/api/friends')).body).toEqual({ friends: [], incoming: [], outgoing: [] })
      expect((await a.agent.get('/api/friends')).body.friends).toHaveLength(1)
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(2)

      // last member leaves: every friendship of the household is gone
      expect((await a.agent.post('/api/households/leave')).status).toBe(200)
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(0)
      expect((await b.agent.get('/api/friends')).body).toEqual({ friends: [], incoming: [], outgoing: [] })
      expect((await c.agent.get('/api/friends')).body.outgoing).toEqual([])
    })

    it('the auto-created "My kitchen" loses its friends when its only member leaves', async () => {
      const a = await register('a')
      const b = await register('b')
      await befriend(a, b)
      expect((await a.agent.post('/api/households/leave')).status).toBe(200)
      expect((await b.agent.get('/api/friends')).body.friends).toEqual([])
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(0)
    })

    it('a user who left cannot act on the old household', async () => {
      const a = await register('a')
      const b = await register('b')
      await befriend(a, b)
      const hb = await householdOf(b)
      await a.agent.post('/api/households/leave')
      expect((await a.agent.delete(`/api/friends/${hb}`)).status).toBe(404)
      expect((await a.agent.get(`/api/friends/${hb}/recipes`)).status).toBe(404)
    })

    it('two members leaving at the same time still clean up', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      const house = await makeHousehold(a, 'Frtest A Kitchen')
      await db().run('UPDATE users SET household_id = $1 WHERE id = $2', [house.id, b.user.id])
      await befriend(c, a)
      await Promise.all([a.agent.post('/api/households/leave'), b.agent.post('/api/households/leave')])
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(0)
    })

    it('deleting a household removes its friendships', async () => {
      const a = await register('a')
      const b = await register('b')
      await befriend(a, b)
      const ha = await householdOf(a)
      await db().run('UPDATE users SET household_id = NULL WHERE id = $1', [a.user.id])
      await db().run('DELETE FROM households WHERE id = $1', [ha])
      expect(await db().all('SELECT * FROM household_friendships')).toHaveLength(0)
    })
  })

  describe('a household created for a user keeps their shopping list', () => {
    const addItems = async (u: any) => {
      for (const name of ['eggs', 'onion']) {
        await db().run(`INSERT INTO shopping_lists (id, user_id, ingredient) VALUES ($1, $2, $3)`, [`fr-sl-${u.key}-${name}`, u.user.id, name])
      }
    }
    const items = async (u: any) => (await u.agent.get('/api/shopping-list')).body.map((i: any) => i.ingredient).sort()

    it('receiving a friend request', async () => {
      const a = await register('a')
      const v = await register('h')
      await addItems(v)
      expect(await items(v)).toEqual(['eggs', 'onion'])
      expect((await requestFriend(a, v)).status).toBe(201)
      expect(await householdOf(v)).toBeTruthy()
      expect(await items(v)).toEqual(['eggs', 'onion'])
    })

    it('fetching the own friend code, and accepting a link', async () => {
      const a = await register('a')
      const v = await register('h')
      const w = await register('i')
      await addItems(v)
      await addItems(w)
      expect((await v.agent.get('/api/friends/code')).status).toBe(200)
      expect(await items(v)).toEqual(['eggs', 'onion'])
      const code = (await a.agent.get('/api/friends/code')).body.code
      expect((await w.agent.post(`/api/friends/link/${code}`)).status).toBe(201)
      expect(await items(w)).toEqual(['eggs', 'onion'])
    })

    it('creating or joining a household', async () => {
      const a = await register('a')
      const v = await register('h')
      const w = await register('i')
      await addItems(v)
      await addItems(w)
      await makeHousehold(v, 'Frtest V')
      expect(await items(v)).toEqual(['eggs', 'onion'])
      const house = await makeHousehold(a, 'Frtest A')
      expect((await w.agent.post('/api/households/join').send({ inviteCode: house.inviteCode })).status).toBe(200)
      expect(await items(w)).toEqual(['eggs', 'onion'])
    })
  })

  describe('leaving and creating households keep the shopping list', () => {
    const addItems = async (u: any) => {
      for (const name of ['eggs', 'onion']) {
        await db().run(`INSERT INTO shopping_lists (id, user_id, ingredient) VALUES ($1, $2, $3)`, [`fr-sl-${u.key}-${name}`, u.user.id, name])
      }
    }
    const items = async (u: any) => (await u.agent.get('/api/shopping-list')).body.map((i: any) => i.ingredient).sort()

    it('the last member leaving an automatic household takes their items to the next one', async () => {
      const a = await register('a')
      const v = await register('h')
      await addItems(v)
      expect((await requestFriend(a, v)).status).toBe(201)
      expect(await items(v)).toEqual(['eggs', 'onion'])
      expect((await v.agent.post('/api/households/leave')).status).toBe(200)
      const b = await register('b')
      const house = await makeHousehold(b, 'Frtest B')
      expect((await v.agent.post('/api/households/join').send({ inviteCode: house.inviteCode })).status).toBe(200)
      expect(await items(v)).toEqual(['eggs', 'onion'])
    })

    it('items stay with a household that still has members', async () => {
      const a = await register('a')
      const b = await register('b')
      await addItems(b)
      const house = await makeHousehold(a, 'Frtest A')
      expect((await b.agent.post('/api/households/join').send({ inviteCode: house.inviteCode })).status).toBe(200)
      expect((await b.agent.post('/api/households/leave')).status).toBe(200)
      expect(await items(a)).toEqual(['eggs', 'onion'])
    })

    it('two creations at the same moment: one wins, the list stays with the winner', async () => {
      const v = await register('h')
      await addItems(v)
      const res = await Promise.allSettled([
        householdModel.create({ name: 'Frtest one' }, v.user.id),
        householdModel.create({ name: 'Frtest two' }, v.user.id)
      ])
      expect(res.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
      expect(await items(v)).toEqual(['eggs', 'onion'])
    })

    it('a creation racing the automatic household does not lose the list', async () => {
      const v = await register('h')
      await addItems(v)
      await Promise.allSettled([
        householdModel.create({ name: 'Frtest one' }, v.user.id),
        householdModel.ensureHousehold(v.user.id)
      ])
      expect(await items(v)).toEqual(['eggs', 'onion'])
    })
  })

  describe('removing a friend gives the removing household a new friend code', () => {
    const code = async (u: any) => (await u.agent.get('/api/friends/code')).body.code

    it('the old link stops working, other friends stay, the other side keeps its code', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      await befriend(a, b)
      await befriend(a, c)
      const [oldA, oldB] = [await code(a), await code(b)]
      const hb = await householdOf(b)
      expect((await a.agent.delete(`/api/friends/${hb}`)).status).toBe(200)
      expect(await code(a)).not.toBe(oldA)
      expect(await code(b)).toBe(oldB)
      // the old link is "not valid" for preview and for connecting
      expect((await b.agent.get(`/api/friends/link/${oldA}`)).status).toBe(404)
      expect((await b.agent.post(`/api/friends/link/${oldA}`)).status).toBe(404)
      expect((await b.agent.get('/api/friends')).body.friends).toEqual([])
      // the new link works, and the remaining friend is untouched
      expect((await b.agent.post(`/api/friends/link/${await code(a)}`)).status).toBe(201)
      expect((await c.agent.get('/api/friends')).body.friends).toHaveLength(1)
    })

    it('a failed removal changes nothing; declining and cancelling keep the code', async () => {
      const a = await register('a')
      const b = await register('b')
      const before = await code(a)
      expect((await a.agent.delete(`/api/friends/${await householdOf(b)}`)).status).toBe(404)
      expect(await code(a)).toBe(before)
      const sent = await requestFriend(a, b)
      expect((await b.agent.post(`/api/friends/requests/${sent.body.request.id}/decline`)).status).toBe(200)
      expect(await code(a)).toBe(before)
    })
  })

  describe('model helpers', () => {
    it('areFriends is symmetric and only count accepted friendships', async () => {
      const a = await register('a')
      const b = await register('b')
      const c = await register('c')
      await befriend(a, b)
      await requestFriend(a, c)
      const [ha, hb, hc] = [await householdOf(a), await householdOf(b), await householdOf(c)]
      expect(await friendshipModel.areFriends(ha, hb)).toBe(true)
      expect(await friendshipModel.areFriends(hb, ha)).toBe(true)
      expect(await friendshipModel.areFriends(ha, hc)).toBe(false)
      expect(await friendshipModel.areFriends(ha, ha)).toBe(false)
      expect(await friendshipModel.areFriends(ha, '')).toBe(false)
    })
  })

  describe('schema', () => {
    const migration = readFileSync(join(__dirname, '../../migrations/20261219_05_friendships.sql'), 'utf8')

    it('every household has a unique friend code, including ones inserted without one', async () => {
      await db().run(`INSERT INTO households (id, name, invite_code, created_by) VALUES ('fr-raw-h', 'Frtest raw', 'fr-raw-code', 'x')`)
      try {
        const rows = await db().all('SELECT friend_code FROM households')
        expect(rows.every(r => typeof r.friend_code === 'string' && r.friend_code.length === 20)).toBe(true)
        expect(new Set(rows.map(r => r.friend_code)).size).toBe(rows.length)
      } finally {
        await db().run(`DELETE FROM households WHERE id = 'fr-raw-h'`)
      }
    })

    it('the migration file is repeatable and backfills households that have no code', async () => {
      await db().run(`INSERT INTO households (id, name, invite_code, created_by) VALUES ('fr-old-h', 'Frtest old', 'fr-old-code', 'x')`)
      try {
        const before = (await db().get(`SELECT friend_code FROM households WHERE id = 'fr-old-h'`)).friend_code
        // Simulate a household from before the column existed
        await db().run('ALTER TABLE households ALTER COLUMN friend_code DROP NOT NULL')
        await db().run(`UPDATE households SET friend_code = NULL WHERE id = 'fr-old-h'`)
        await db().query(migration)
        await db().query(migration)
        const after = (await db().get(`SELECT friend_code FROM households WHERE id = 'fr-old-h'`)).friend_code
        expect(after).toMatch(/^[a-f0-9]{20}$/)
        expect(after).not.toBe(before)
        const nullable = await db().get(
          `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'households' AND column_name = 'friend_code'`)
        expect(nullable.is_nullable).toBe('NO')
      } finally {
        await db().run(`DELETE FROM households WHERE id = 'fr-old-h'`)
        await db().run('ALTER TABLE households ALTER COLUMN friend_code SET NOT NULL')
      }
    })
  })
})
