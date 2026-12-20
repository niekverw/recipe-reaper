import request from 'supertest'
import { app } from '../index'
import { registerUser } from './helpers/registerUser'
import { PostgreSQLDatabase } from '../models/database-pg'
import { userModel } from '../models/userModel'
import { ensureUsernames } from '../models/usernameBackfill'
import {
  generateUsername, generateThreeWordUsername, generateFallbackUsername, validateUsernameFormat, RESERVED_USERNAMES,
  ADJECTIVES, NOUNS, FOODS
} from '../utils/usernameGenerator'

const EMAILS = ['un-a@example.com', 'un-b@example.com', 'un-g@example.com', 'un-race@example.com']
const db = () => PostgreSQLDatabase.getInstance()

const register = (email: string) => registerUser({ email, displayName: 'Un Test' })

describe('username generator', () => {
  it('always produces valid, short, lowercase handles', () => {
    for (let i = 0; i < 2000; i++) {
      const name = generateUsername()
      expect(validateUsernameFormat(name)).toBeNull()
      expect(name.length).toBeLessThanOrEqual(24)
      expect(name).toBe(name.toLowerCase())
      expect(name).not.toMatch(/\d/)
      expect(RESERVED_USERNAMES.has(name)).toBe(false)
    }
  })

  it('three-word fallback is valid, digit-free and themed', () => {
    const words = new Set([...ADJECTIVES, ...NOUNS, ...FOODS])
    for (let i = 0; i < 2000; i++) {
      const name = generateThreeWordUsername()
      expect(validateUsernameFormat(name)).toBeNull()
      expect(name).not.toMatch(/\d/)
      const parts = name.split('-')
      expect(parts).toHaveLength(3)
      parts.forEach(p => expect(words.has(p)).toBe(true))
    }
  })

  it('uses the themed word lists', () => {
    const words = new Set([...ADJECTIVES, ...NOUNS, ...FOODS, 'reaper', 'of'])
    for (let i = 0; i < 200; i++) {
      const parts = generateUsername().split('-')
      parts.forEach(p => expect(words.has(p)).toBe(true))
    }
  })

  it('has word lists of the specified size', () => {
    expect(ADJECTIVES.length).toBeGreaterThanOrEqual(40)
    expect(NOUNS.length).toBeGreaterThanOrEqual(20)
    expect(FOODS.length).toBeGreaterThanOrEqual(120)
  })

  it('fallback names are valid', () => {
    expect(validateUsernameFormat(generateFallbackUsername())).toBeNull()
  })
})

describe('username validation', () => {
  it.each(['ab', 'a'.repeat(25), '-abc', 'abc-', '_abc', 'ab c', 'ABC', 'émile', 'a@b', ''])('rejects %j', (u) => {
    expect(validateUsernameFormat(u)).not.toBeNull()
  })
  it.each(['abc', 'a-b', 'a.b_c', 'grim-garlic-13', 'a'.repeat(24), '123'])('accepts %j', (u) => {
    expect(validateUsernameFormat(u)).toBeNull()
  })
  it('rejects reserved names', () => {
    for (const r of ['admin', 'support', 'reaper', 'recipereaper', 'api', 'root', 'system', 'moderator']) {
      expect(RESERVED_USERNAMES.has(r)).toBe(true)
      expect(validateUsernameFormat(r)).toMatch(/reserved/)
    }
  })
  it('rejects non-strings', () => {
    expect(validateUsernameFormat(undefined)).not.toBeNull()
    expect(validateUsernameFormat(42)).not.toBeNull()
  })
})

describe('usernames: signup, uniqueness and endpoints', () => {
  beforeEach(async () => {
    await db().run('DELETE FROM users WHERE email = ANY($1)', [EMAILS])
  })
  afterAll(async () => {
    await db().run('DELETE FROM users WHERE email = ANY($1)', [EMAILS])
  })

  it('assigns a generated username on register and returns it everywhere', async () => {
    const { agent, user } = await register(EMAILS[0])
    expect(validateUsernameFormat(user.username)).toBeNull()

    const me = await agent.get('/api/auth/profile')
    expect(me.body.user.username).toBe(user.username)
    const status = await agent.get('/api/auth/status')
    expect(status.body.user.username).toBe(user.username)

    const login = await request(app).post('/api/auth/login').send({ email: EMAILS[0], password: 'password1' })
    expect(login.body.user.username).toBe(user.username)
  })

  it('assigns a username to Google users', async () => {
    const u = await userModel.createGoogleUser({ email: EMAILS[2], displayName: 'G', googleId: 'un-google-id' })
    expect(validateUsernameFormat(u.username)).toBeNull()
    await db().run('DELETE FROM users WHERE id = $1', [u.id])
  })

  it('Google signup survives repeated generator collisions', async () => {
    const { user: other } = await register(EMAILS[0])
    // The first generated names all collide with an existing user; it must still succeed
    const spy = jest.spyOn(require('../utils/usernameGenerator'), 'generateUsername')
    spy.mockReturnValue(other.username)
    try {
      const u = await userModel.createGoogleUser({ email: EMAILS[2], displayName: 'G', googleId: 'un-google-collide' })
      expect(u.username).not.toBe(other.username)
      expect(validateUsernameFormat(u.username)).toBeNull()
    } finally {
      spy.mockRestore()
    }
  })

  it('model create with a taken username (race past the service check) throws UsernameTakenError', async () => {
    const { user } = await register(EMAILS[0])
    await expect(userModel.create({ username: user.username.toUpperCase(), email: EMAILS[1], password: 'password1', displayName: '' }))
      .rejects.toMatchObject({ name: 'UsernameTakenError' })
  })

  it('a duplicate email is not mistaken for a username collision', async () => {
    await register(EMAILS[0])
    const res = await request(app).post('/api/auth/register')
      .send({ username: 'un-dup-email', email: EMAILS[0], password: 'password1', displayName: 'Dup' })
    expect(res.status).toBe(400)
    expect(res.body.error.message).toMatch(/already exists/)
    // direct model call (bypassing the service pre-check) hits the email unique index
    await expect(userModel.create({ username: 'un-dup-email2', email: EMAILS[0], password: 'password1', displayName: 'Dup' }))
      .rejects.toMatchObject({ name: 'EmailTakenError' })
  })

  it('changing the username requires login; availability and suggestion are public', async () => {
    expect((await request(app).put('/api/users/me/username').send({ username: 'abc-def' })).status).toBe(401)
    const avail = await request(app).get('/api/users/username-available?u=un-signed-out-free')
    expect(avail.status).toBe(200)
    expect(avail.body).toEqual({ available: true })
    const { user } = await register(EMAILS[0])
    // signed out there is no "current" name: your own name just reads as taken
    expect((await request(app).get('/api/users/username-available').query({ u: user.username })).body)
      .toMatchObject({ available: false, reason: expect.stringMatching(/taken/) })
    expect((await request(app).get('/api/users/username-available?u=ab')).body).toMatchObject({ available: false })
    const sug = await request(app).get('/api/users/username-suggestion')
    expect(sug.status).toBe(200)
    expect(validateUsernameFormat(sug.body.username)).toBeNull()
  })

  it('username-available: format, reserved, taken (case-insensitive), own, free', async () => {
    const { agent, user } = await register(EMAILS[0])
    const { user: b } = await register(EMAILS[1])
    const check = async (u?: string) =>
      (await agent.get('/api/users/username-available').query(u === undefined ? {} : { u })).body

    expect(await check('ab')).toMatchObject({ available: false })
    expect((await check('ab')).reason).toMatch(/at least 3/)
    expect(await check('admin')).toMatchObject({ available: false, reason: expect.stringMatching(/reserved/) })
    expect(await check()).toMatchObject({ available: false })
    expect(await check(b.username.toUpperCase())).toMatchObject({ available: false, reason: expect.stringMatching(/taken/) })
    expect(await check(user.username)).toMatchObject({ available: true, current: true })
    // own name in other capitalization is an allowed edit
    expect(await check(user.username.toUpperCase())).toEqual({ available: true, current: true })
    expect(await check('un-test-free-name')).toEqual({ available: true })
  })

  it('username-suggestion returns a valid free handle', async () => {
    const { agent } = await register(EMAILS[0])
    const res = await agent.get('/api/users/username-suggestion')
    expect(res.status).toBe(200)
    expect(validateUsernameFormat(res.body.username)).toBeNull()
    expect(await userModel.usernameTaken(res.body.username)).toBe(false)
  })

  it('PUT /me/username changes the name, lowercases it and updates profile', async () => {
    const { agent } = await register(EMAILS[0])
    const res = await agent.put('/api/users/me/username').send({ username: '  Un-New-Name ' })
    expect(res.status).toBe(200)
    expect(res.body.username).toBe('un-new-name')
    expect(res.body.user.username).toBe('un-new-name')
    expect(res.body.user.email).toBe(EMAILS[0])
    const me = await agent.get('/api/auth/profile')
    expect(me.body.user.username).toBe('un-new-name')
  })

  it('PUT /me/username rejects invalid and taken names; a freed name is reusable', async () => {
    const a = await register(EMAILS[0])
    const b = await register(EMAILS[1])
    expect((await a.agent.put('/api/users/me/username').send({ username: 'x' })).status).toBe(400)
    expect((await a.agent.put('/api/users/me/username').send({ username: 'admin' })).status).toBe(400)
    expect((await a.agent.put('/api/users/me/username').send({})).status).toBe(400)
    expect((await a.agent.put('/api/users/me/username').send({ username: 7 })).status).toBe(400)

    const taken = await a.agent.put('/api/users/me/username').send({ username: b.user.username.toUpperCase() })
    expect(taken.status).toBe(409)

    // b moves away, then a may take b's old name
    await b.agent.put('/api/users/me/username').send({ username: 'un-b-moved' })
    const ok = await a.agent.put('/api/users/me/username').send({ username: b.user.username })
    expect(ok.status).toBe(200)
  })

  it('changing only the capitalization of your own name works', async () => {
    const { agent } = await register(EMAILS[0])
    const res = await agent.put('/api/users/me/username').send({ username: 'un-case-name' })
    expect(res.status).toBe(200)
    const again = await agent.put('/api/users/me/username').send({ username: 'UN-CASE-NAME' })
    expect(again.status).toBe(200)
  })

  it('concurrent changes to the same name: one wins, the other gets 409 (never 500)', async () => {
    const a = await register(EMAILS[0])
    const b = await register(EMAILS[1])
    const results = await Promise.all([
      a.agent.put('/api/users/me/username').send({ username: 'un-race-name' }),
      b.agent.put('/api/users/me/username').send({ username: 'un-race-name' })
    ])
    expect(results.map(r => r.status).sort()).toEqual([200, 409])
  })

  it('model maps a unique violation on the index to a clean error', async () => {
    const a = await register(EMAILS[0])
    const b = await register(EMAILS[1])
    await expect(userModel.updateUsername(a.user.id, b.user.username.toUpperCase()))
      .rejects.toMatchObject({ name: 'UsernameTakenError' })
  })

  it('enforces case-insensitive uniqueness in the database', async () => {
    const { user } = await register(EMAILS[0])
    await expect(db().run(
      `INSERT INTO users (id, email, password_hash, display_name, username)
       VALUES ('un-dupe', 'un-dupe@example.com', 'x', 'x', $1)`, [user.username.toUpperCase()]
    )).rejects.toMatchObject({ code: '23505' })
  })
})

describe('username backfill', () => {
  const ids = ['un-bf-1', 'un-bf-2', 'un-bf-3']

  async function withNullable<T>(fn: () => Promise<T>): Promise<T> {
    await db().run('ALTER TABLE users ALTER COLUMN username DROP NOT NULL')
    try { return await fn() } finally { await ensureUsernames(db()) }
  }

  afterAll(async () => {
    await db().run('DELETE FROM users WHERE id = ANY($1)', [ids])
  })

  it('fills only users without a username, keeps existing ones, is repeatable, ends NOT NULL', async () => {
    await withNullable(async () => {
      for (const id of ids) {
        await db().run(
          `INSERT INTO users (id, email, password_hash, display_name, username)
           VALUES ($1, $1 || '@example.com', 'x', 'x', NULL) ON CONFLICT (id) DO NOTHING`, [id])
      }
      await db().run(`UPDATE users SET username = 'un-bf-keep' WHERE id = 'un-bf-3'`)
      await db().run(`UPDATE users SET username = NULL WHERE id IN ('un-bf-1','un-bf-2')`)

      await ensureUsernames(db())
      const rows = (await db().query('SELECT id, username FROM users WHERE id = ANY($1) ORDER BY id', [ids])).rows
      expect(rows[2].username).toBe('un-bf-keep')
      for (const r of rows) expect(validateUsernameFormat(r.username)).toBeNull()
      expect(new Set(rows.map((r: any) => r.username.toLowerCase())).size).toBe(3)

      const before = rows.map((r: any) => r.username)
      await ensureUsernames(db())
      const after = (await db().query('SELECT username FROM users WHERE id = ANY($1) ORDER BY id', [ids])).rows
      expect(after.map((r: any) => r.username)).toEqual(before)
    })
    const col = await db().get<{ is_nullable: string }>(
      `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'username'`)
    expect(col?.is_nullable).toBe('NO')
  })

  it('retries when the generated name is taken during backfill', async () => {
    await withNullable(async () => {
      await db().run(`INSERT INTO users (id, email, password_hash, display_name, username)
        VALUES ('un-bf-1', 'un-bf-1@example.com', 'x', 'x', 'un-bf-taken') ON CONFLICT (id) DO UPDATE SET username = 'un-bf-taken'`)
      await db().run(`INSERT INTO users (id, email, password_hash, display_name, username)
        VALUES ('un-bf-2', 'un-bf-2@example.com', 'x', 'x', NULL) ON CONFLICT (id) DO UPDATE SET username = NULL`)
      const spy = jest.spyOn(require('../utils/usernameGenerator'), 'generateUsername')
      spy.mockReturnValue('un-bf-taken')
      try {
        await ensureUsernames(db())
      } finally {
        spy.mockRestore()
      }
      const r = await db().get<{ username: string }>('SELECT username FROM users WHERE id = $1', ['un-bf-2'])
      expect(r!.username).not.toBe('un-bf-taken')
      expect(validateUsernameFormat(r!.username)).toBeNull()
    })
  })
})
