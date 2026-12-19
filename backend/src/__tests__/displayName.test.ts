import request from 'supertest'
import { app } from '../index'
import { PostgreSQLDatabase } from '../models/database-pg'
import { userModel } from '../models/userModel'
import { authService } from '../services/authService'
import { MAX_DISPLAY_NAME_LENGTH, normalizeDisplayName, validateDisplayName } from '../utils/displayName'

const EMAILS = ['dn-a@example.com', 'dn-g@example.com', 'dn-new@example.com', 'dn-pw@example.com']
const db = () => PostgreSQLDatabase.getInstance()

async function register(email: string) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/register').send({ email, password: 'password1', displayName: 'Dn Test' })
  expect(res.status).toBe(201)
  return { agent, user: res.body.user }
}

describe('display name validation', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeDisplayName('  Ann \t  van\n Dam ')).toBe('Ann van Dam')
  })
  it.each(['', '   ', undefined, 42, null])('rejects empty or non-string %j', (v) => {
    expect(validateDisplayName(v)).not.toBeNull()
  })
  it('rejects control and bidi override characters', () => {
    expect(validateDisplayName('Ann\u0000')).toMatch(/not allowed/)
    expect(validateDisplayName('Ann\u202Emaerc')).toMatch(/not allowed/)
  })
  it('limits the length in characters, after normalizing', () => {
    expect(validateDisplayName('a'.repeat(MAX_DISPLAY_NAME_LENGTH))).toBeNull()
    expect(validateDisplayName('a'.repeat(MAX_DISPLAY_NAME_LENGTH + 1))).toMatch(/at most/)
    expect(validateDisplayName(`  ${'a'.repeat(MAX_DISPLAY_NAME_LENGTH)}  `)).toBeNull()
    expect(validateDisplayName('é'.repeat(MAX_DISPLAY_NAME_LENGTH))).toBeNull()
  })
  it('accepts ordinary names, accents, emoji and markup-looking text (shown as plain text)', () => {
    for (const n of ['Niek', 'Zoë O\'Brien-Smith', '李小龍', 'Chef 🔥', '<b>Ann</b>']) {
      expect(validateDisplayName(n)).toBeNull()
    }
  })
})

describe('PUT /api/users/me/display-name', () => {
  beforeEach(async () => {
    await db().run('DELETE FROM users WHERE email = ANY($1)', [EMAILS])
  })
  afterAll(async () => {
    await db().run('DELETE FROM users WHERE email = ANY($1)', [EMAILS])
  })

  it('requires login', async () => {
    expect((await request(app).put('/api/users/me/display-name').send({ displayName: 'X' })).status).toBe(401)
  })

  it('saves a normalized name and returns the updated user', async () => {
    const { agent } = await register(EMAILS[0])
    const res = await agent.put('/api/users/me/display-name').send({ displayName: '  Ann   van Dam ' })
    expect(res.status).toBe(200)
    expect(res.body.displayName).toBe('Ann van Dam')
    expect(res.body.user.displayName).toBe('Ann van Dam')
    expect((await agent.get('/api/auth/status')).body.user.displayName).toBe('Ann van Dam')
  })

  it('stores markup as plain text, unchanged', async () => {
    const { agent } = await register(EMAILS[0])
    const res = await agent.put('/api/users/me/display-name').send({ displayName: '<img src=x>' })
    expect(res.status).toBe(200)
    expect(res.body.displayName).toBe('<img src=x>')
  })

  it.each([
    [{}, /required/],
    [{ displayName: '   ' }, /required/],
    [{ displayName: 7 }, /required/],
    [{ displayName: 'a'.repeat(MAX_DISPLAY_NAME_LENGTH + 1) }, /at most/],
    [{ displayName: 'bad\u0007' }, /not allowed/]
  ])('rejects %j with 400 and keeps the old name', async (body, message) => {
    const { agent } = await register(EMAILS[0])
    const res = await agent.put('/api/users/me/display-name').send(body)
    expect(res.status).toBe(400)
    expect(res.body.error.message).toMatch(message)
    expect((await agent.get('/api/auth/status')).body.user.displayName).toBe('Dn Test')
  })

  it('only changes the signed-in user', async () => {
    const { agent } = await register(EMAILS[0])
    const { user: other } = await register(EMAILS[3])
    await agent.put('/api/users/me/display-name').send({ displayName: 'Changed' })
    expect((await userModel.findById(other.id))?.display_name).toBe('Dn Test')
  })
})

describe('Google sign-in and the display name', () => {
  beforeEach(async () => {
    await db().run('DELETE FROM users WHERE email = ANY($1)', [EMAILS])
  })
  afterAll(async () => {
    await db().run('DELETE FROM users WHERE email = ANY($1)', [EMAILS])
  })

  it('uses Google\'s name for a new account (normalized and capped)', async () => {
    const row = await authService.googleSignIn({ email: EMAILS[2], googleId: 'dn-g-new', displayName: '  Grace   Hopper ' })
    expect(row.display_name).toBe('Grace Hopper')
    expect(row.google_id).toBe('dn-g-new')
    expect(row.username).toBeTruthy()

    const long = await authService.googleSignIn({ email: EMAILS[1], googleId: 'dn-g-long', displayName: 'x'.repeat(80) })
    expect(long.display_name).toBe('x'.repeat(MAX_DISPLAY_NAME_LENGTH))
  })

  it('falls back to "Google User" when Google sends no name', async () => {
    const row = await authService.googleSignIn({ email: EMAILS[2], googleId: 'dn-g-empty', displayName: '' })
    expect(row.display_name).toBe('Google User')
  })

  it('never overwrites a name the user changed, on later sign-ins', async () => {
    const first = await authService.googleSignIn({ email: EMAILS[1], googleId: 'dn-g-1', displayName: 'Google Name' })
    await userModel.updateDisplayName(first.id, 'My Own Name')
    const again = await authService.googleSignIn({ email: EMAILS[1], googleId: 'dn-g-1', displayName: 'Google Name' })
    expect(again.id).toBe(first.id)
    expect(again.display_name).toBe('My Own Name')
    expect((await userModel.findById(first.id))?.display_name).toBe('My Own Name')
  })

  it('linking Google to a password account keeps its name', async () => {
    const { user } = await register(EMAILS[3])
    const row = await authService.googleSignIn({ email: EMAILS[3], googleId: 'dn-g-link', displayName: 'Google Name' })
    expect(row.id).toBe(user.id)
    expect(row.google_id).toBe('dn-g-link')
    expect(row.display_name).toBe('Dn Test')
  })
})
