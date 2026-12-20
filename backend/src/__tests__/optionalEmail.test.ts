import request from 'supertest'
import { app } from '../index'
import { PostgreSQLDatabase } from '../models/database-pg'
import { emailService } from '../services/emailService'
import { authService } from '../services/authService'
import { householdModel } from '../models/householdModel'
import { userModel } from '../models/userModel'
import { loginIdentifier } from '../utils/loginIdentifier'
import { loginKey } from '../middleware/rateLimiters'
import { registerUser } from './helpers/registerUser'

const db = () => PostgreSQLDatabase.getInstance()
const USERNAMES = ['oe-plain', 'oe-mail', 'oe-google', 'oe-other', 'oe-pw']
const EMAILS = ['oe-mail@example.com', 'oe-other@example.com', 'oe-google@example.com', 'oe-new@example.com']
// The Google-by-id test stores EMAILS[3] on the account to simulate an email change
const PW = 'password1'

async function cleanup() {
  await db().run('DELETE FROM users WHERE lower(username) = ANY($1) OR email = ANY($2)', [USERNAMES, EMAILS])
}

const reg = (body: object) => request(app).post('/api/auth/register').send(body)

describe('optional email accounts', () => {
  beforeEach(cleanup)
  afterAll(cleanup)

  describe('register', () => {
    it('works with username + password only', async () => {
      const res = await reg({ username: 'oe-plain', password: PW })
      expect(res.status).toBe(201)
      expect(res.body.user.username).toBe('oe-plain')
      expect(res.body.user.email).toBeNull()
      expect(res.body.user.displayName).toBe('')
      const row = await db().get<{ email: string | null; display_name: string }>('SELECT email, display_name FROM users WHERE username = $1', ['oe-plain'])
      expect(row?.email).toBeNull()
      expect(row?.display_name).toBe('')
    })

    it('stores NULL for a blank email and allows several such accounts', async () => {
      expect((await reg({ username: 'oe-plain', password: PW, email: '', displayName: '' })).status).toBe(201)
      expect((await reg({ username: 'oe-other', password: PW, email: '' })).status).toBe(201)
    })

    it('works with email and name, lowercasing the email', async () => {
      const res = await reg({ username: 'oe-mail', password: PW, email: 'OE-Mail@Example.com', displayName: ' Ann  B ' })
      expect(res.status).toBe(201)
      expect(res.body.user.email).toBe('oe-mail@example.com')
      expect(res.body.user.displayName).toBe('Ann B')
    })

    it('rejects a duplicate username case-insensitively', async () => {
      await reg({ username: 'oe-plain', password: PW })
      const res = await reg({ username: 'OE-Plain', password: PW })
      expect(res.status).toBe(400)
      expect(res.body.error.message).toBe('That username is already taken')
    })

    it('rejects a duplicate email', async () => {
      await reg({ username: 'oe-mail', password: PW, email: EMAILS[0] })
      const res = await reg({ username: 'oe-other', password: PW, email: EMAILS[0].toUpperCase() })
      expect(res.status).toBe(400)
      expect(res.body.error.message).toMatch(/already exists/)
    })

    it('rejects invalid usernames, missing username, bad email', async () => {
      expect((await reg({ username: 'a b', password: PW })).status).toBe(400)
      expect((await reg({ username: 'x@y', password: PW })).status).toBe(400)
      expect((await reg({ password: PW, email: EMAILS[0] })).status).toBe(400)
      expect((await reg({ username: 'oe-plain', password: PW, email: 'nope' })).status).toBe(400)
      expect((await reg({ username: 'oe-plain', password: 'x' })).status).toBe(400)
    })
  })

  describe('login', () => {
    beforeEach(async () => {
      await reg({ username: 'oe-plain', password: PW })
      await reg({ username: 'oe-mail', password: PW, email: EMAILS[0] })
    })
    const login = (body: object) => request(app).post('/api/auth/login').send(body)

    it('logs in by username, case-insensitively', async () => {
      const res = await login({ identifier: 'OE-Plain', password: PW })
      expect(res.status).toBe(200)
      expect(res.body.user.username).toBe('oe-plain')
      expect(res.body.user.email).toBeNull()
    })

    it('logs in by email in any case', async () => {
      expect((await login({ identifier: ' OE-Mail@Example.COM ', password: PW })).status).toBe(200)
    })

    it('still accepts the legacy { email } body', async () => {
      expect((await login({ email: EMAILS[0], password: PW })).status).toBe(200)
      expect((await login({ email: 'oe-plain', password: PW })).status).toBe(200)
    })

    it('rejects wrong password and unknown accounts with one message', async () => {
      for (const body of [
        { identifier: 'oe-plain', password: 'wrong-pass' },
        { identifier: 'nobody-here', password: PW },
        { identifier: 'nobody@example.com', password: PW },
        { identifier: '', password: PW }
      ]) {
        const res = await login(body)
        expect(res.status).toBe(401)
        expect(res.body.error.message).toBe('Invalid username/email or password')
      }
    })

    it('a Google-only account cannot log in with a password', async () => {
      await reg({ username: 'oe-google', password: PW, email: EMAILS[2] })
      await db().run("UPDATE users SET password_hash = '', google_id = 'oe-g-id' WHERE username = 'oe-google'")
      expect((await login({ identifier: 'oe-google', password: '' })).status).toBe(401)
      expect((await login({ identifier: EMAILS[2], password: PW })).status).toBe(401)
    })
  })

  describe('forgot password', () => {
    it('answers generically and sends nothing for a username-only account', async () => {
      const spy = jest.spyOn(emailService, 'sendPasswordResetEmail').mockResolvedValue(undefined as any)
      try {
        await reg({ username: 'oe-plain', password: PW })
        const res = await request(app).post('/api/auth/forgot-password').send({ email: 'oe-plain@example.com' })
        expect(res.status).toBe(200)
        await new Promise(r => setTimeout(r, 50))
        expect(spy).not.toHaveBeenCalled()
      } finally {
        spy.mockRestore()
      }
    })
  })

  describe('PUT /api/users/me/email', () => {
    const put = (agent: request.Agent, email: unknown, currentPassword: unknown = PW) =>
      agent.put('/api/users/me/email').send({ email, currentPassword })

    const signedIn = async (username: string, email?: string) =>
      (await registerUser({ username, email, password: PW })).agent

    it('requires login', async () => {
      expect((await request(app).put('/api/users/me/email').send({ email: 'a@b.com', currentPassword: PW })).status).toBe(401)
    })

    it('sets, changes and removes the email', async () => {
      const agent = await signedIn('oe-plain')
      let res = await put(agent, ' OE-New@Example.com ')
      expect(res.status).toBe(200)
      expect(res.body.user.email).toBe('oe-new@example.com')
      expect((await request(app).post('/api/auth/login').send({ identifier: 'oe-new@example.com', password: PW })).status).toBe(200)

      res = await put(agent, 'oe-mail@example.com')
      expect(res.body.user.email).toBe('oe-mail@example.com')

      res = await put(agent, null)
      expect(res.status).toBe(200)
      expect(res.body.user.email).toBeNull()
      expect((await agent.get('/api/auth/status')).body.user.email).toBeNull()

      await put(agent, 'oe-mail@example.com')
      res = await put(agent, '')
      expect(res.body.user.email).toBeNull()
    })

    it('requires the current password and leaves the email alone without it', async () => {
      const agent = await signedIn('oe-mail', EMAILS[0])
      for (const pw of [null, '', 'wrong-pass', 42]) {
        const res = await put(agent, 'oe-new@example.com', pw)
        expect(res.status).toBe(400)
        expect(res.body.error.message).toBe('Current password is incorrect')
      }
      expect((await put(agent, null, 'wrong-pass')).status).toBe(400)
      expect((await agent.get('/api/auth/status')).body.user.email).toBe(EMAILS[0])
    })

    it('setting your own current email again is fine', async () => {
      const agent = await signedIn('oe-mail', EMAILS[0])
      expect((await put(agent, EMAILS[0])).status).toBe(200)
    })

    it('rejects a duplicate email', async () => {
      await signedIn('oe-other', EMAILS[1])
      const agent = await signedIn('oe-plain')
      const res = await put(agent, EMAILS[1].toUpperCase())
      expect(res.status).toBe(400)
      expect(res.body.error.message).toBe('An account with this email already exists')
    })

    it('rejects an invalid email', async () => {
      const agent = await signedIn('oe-plain')
      expect((await put(agent, 'nope')).status).toBe(400)
      expect((await put(agent, 42)).status).toBe(400)
    })

    it('invalidates pending password-reset links when the email changes, not when it stays', async () => {
      const spy = jest.spyOn(emailService, 'sendPasswordResetEmail').mockResolvedValue(undefined as any)
      try {
        const agent = await signedIn('oe-mail', EMAILS[0])
        const pending = () => db().get<{ n: string }>(
          `SELECT count(*) AS n FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
            WHERE u.username = 'oe-mail' AND t.used_at IS NULL`)
        await request(app).post('/api/auth/forgot-password').send({ email: EMAILS[0] })
        expect(Number((await pending())!.n)).toBe(1)
        await put(agent, EMAILS[0])
        expect(Number((await pending())!.n)).toBe(1)
        expect((await put(agent, 'oe-new@example.com')).status).toBe(200)
        expect(Number((await pending())!.n)).toBe(0)
      } finally {
        spy.mockRestore()
      }
    })

    describe('Google-linked account', () => {
      it('cannot remove or change its email', async () => {
        const agent = await signedIn('oe-google', EMAILS[2])
        await db().run("UPDATE users SET google_id = 'oe-g-id' WHERE username = 'oe-google'")
        let res = await put(agent, null)
        expect(res.status).toBe(400)
        expect(res.body.error.message).toMatch(/Google.*removed/)
        res = await put(agent, 'oe-new@example.com')
        expect(res.status).toBe(400)
        expect(res.body.error.message).toMatch(/Google.*changed/)
        expect((await agent.get('/api/auth/status')).body.user.email).toBe(EMAILS[2])
        // re-submitting the same address is a no-op, not an error
        expect((await put(agent, EMAILS[2])).status).toBe(200)
      })

      it('googleSignIn finds a linked user by google_id even if the stored email differs', async () => {
        await registerUser({ username: 'oe-google', email: EMAILS[2], password: PW })
        await db().run("UPDATE users SET google_id = 'oe-g-id', email = $1 WHERE username = 'oe-google'", [EMAILS[3]])
        const row = await authService.googleSignIn({ email: EMAILS[2], googleId: 'oe-g-id', displayName: 'G' })
        expect(row.username).toBe('oe-google')
        expect(row.email).toBe(EMAILS[3])
        expect((await db().get<{ n: string }>('SELECT count(*) AS n FROM users WHERE google_id = $1', ['oe-g-id']))!.n).toBe('1')
      })
    })
  })

  describe('login identifier and limiter keys', () => {
    it('prefers a non-blank identifier, falls back to legacy email, trims', () => {
      expect(loginIdentifier({ identifier: '  Alice ' })).toBe('Alice')
      expect(loginIdentifier({ identifier: '', email: 'x@y.com' })).toBe('x@y.com')
      expect(loginIdentifier({ identifier: '   ', email: ' x@y.com ' })).toBe('x@y.com')
      expect(loginIdentifier({ identifier: 42 })).toBe('')
      expect(loginIdentifier(undefined)).toBe('')
    })

    it('limiter key is normalized and matches the account the login targets', () => {
      const req = (body: object) => ({ ip: '1.2.3.4', socket: {}, body }) as any
      expect(loginKey(req({ identifier: '  Alice ' }))).toBe(loginKey(req({ identifier: 'alice' })))
      expect(loginKey(req({ identifier: '', email: 'X@Y.com' }))).toBe(loginKey(req({ identifier: 'x@y.com' })))
      expect(loginKey(req({ identifier: 'alice' }))).not.toBe(loginKey(req({ identifier: 'bob' })))
    })
  })

  describe('household members', () => {
    it('getWithMembers includes each member\'s username', async () => {
      const { user } = await registerUser({ username: 'oe-plain', password: PW })
      const household = await householdModel.create({ name: 'Oe test house' }, user.id)
      try {
        const full = await householdModel.getWithMembers(household.id)
        expect(full!.members).toEqual([expect.objectContaining({ id: user.id, username: 'oe-plain', email: null })])
      } finally {
        await userModel.updateHousehold(user.id, null)
        await db().run('DELETE FROM households WHERE id = $1', [household.id])
      }
    })
  })

  describe('PUT /api/users/me/display-name', () => {
    it('accepts an empty name and clears it', async () => {
      const agent = request.agent(app)
      await agent.post('/api/auth/register').send({ username: 'oe-plain', password: PW, displayName: 'Ann' })
      const res = await agent.put('/api/users/me/display-name').send({ displayName: '   ' })
      expect(res.status).toBe(200)
      expect(res.body.displayName).toBe('')
      expect(res.body.user.displayName).toBe('')
      expect((await agent.put('/api/users/me/display-name').send({})).status).toBe(400)
    })
  })

  describe('findByEmail', () => {
    it('is case-insensitive', async () => {
      await reg({ username: 'oe-mail', password: PW, email: EMAILS[0] })
      expect((await userModel.findByEmail('OE-MAIL@Example.com'))?.username).toBe('oe-mail')
    })
  })
})
