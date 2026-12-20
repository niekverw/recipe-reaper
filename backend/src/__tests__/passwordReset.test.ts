import request from 'supertest'
import { app } from '../index'
import { PostgreSQLDatabase } from '../models/database-pg'
import { emailService } from '../services/emailService'
import { hashResetToken, authService } from '../services/authService'
import { UserRow } from '../types/user'

jest.mock('../services/emailService', () => ({
  emailService: { sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined) }
}))

const sendMock = emailService.sendPasswordResetEmail as jest.Mock

const EMAIL = 'reset-user@example.com'
const GOOGLE_EMAIL = 'reset-google@example.com'
const OLD_PASSWORD = 'old-password'
const NEW_PASSWORD = 'new-password-123'

function tokenFromLastEmail(): string {
  const calls = sendMock.mock.calls
  const url: string = calls[calls.length - 1][1]
  return new URL(url).searchParams.get('token')!
}

async function login(email: string, password: string) {
  return request(app).post('/api/auth/login').send({ email, password })
}

describe('Password reset and change', () => {
  const db = () => PostgreSQLDatabase.getInstance()

  beforeEach(async () => {
    sendMock.mockClear()
    await db().run('DELETE FROM users WHERE email = ANY($1)', [[EMAIL, GOOGLE_EMAIL]])
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'pwreset-user', email: EMAIL, password: OLD_PASSWORD, displayName: 'Reset User' })
    expect(res.status).toBe(201)
  })

  afterAll(async () => {
    await db().run('DELETE FROM users WHERE email = ANY($1)', [[EMAIL, GOOGLE_EMAIL]])
  })

  describe('POST /api/auth/forgot-password', () => {
    it('gives the same answer for known and unknown emails', async () => {
      const known = await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' })
      expect(known.status).toBe(200)
      expect(unknown.status).toBe(200)
      expect(known.body).toEqual(unknown.body)
      expect(sendMock).toHaveBeenCalledTimes(1)
      expect(sendMock.mock.calls[0][0]).toBe(EMAIL)
    })

    it('matches the email case-insensitively', async () => {
      await request(app).post('/api/auth/forgot-password').send({ email: '  Reset-User@Example.com ' })
      expect(sendMock).toHaveBeenCalledTimes(1)
    })

    it('stores only a hash of the token', async () => {
      await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      const token = tokenFromLastEmail()
      const rows = await db().all<{ token_hash: string }>(
        'SELECT token_hash FROM password_reset_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = $1',
        [EMAIL]
      )
      expect(rows).toHaveLength(1)
      expect(rows[0].token_hash).toBe(hashResetToken(token))
      expect(rows[0].token_hash).not.toContain(token)
    })

    it('rejects an invalid email', async () => {
      const res = await request(app).post('/api/auth/forgot-password').send({ email: 'not-an-email' })
      expect(res.status).toBe(400)
    })
  })

  describe('POST /api/auth/reset-password', () => {
    it('resets the password with a valid token, only once', async () => {
      await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      const token = tokenFromLastEmail()

      const res = await request(app).post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD })
      expect(res.status).toBe(200)

      expect((await login(EMAIL, NEW_PASSWORD)).status).toBe(200)
      expect((await login(EMAIL, OLD_PASSWORD)).status).toBe(401)

      const again = await request(app).post('/api/auth/reset-password').send({ token, password: 'another-one' })
      expect(again.status).toBe(400)
    })

    it('only the newest token works after a second request', async () => {
      await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      const first = tokenFromLastEmail()
      await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      const second = tokenFromLastEmail()

      expect((await request(app).post('/api/auth/reset-password').send({ token: first, password: NEW_PASSWORD })).status).toBe(400)
      expect((await request(app).post('/api/auth/reset-password').send({ token: second, password: NEW_PASSWORD })).status).toBe(200)
    })

    it('rejects an expired token', async () => {
      await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      const token = tokenFromLastEmail()
      await db().run(
        "UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash = $1",
        [hashResetToken(token)]
      )
      const res = await request(app).post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD })
      expect(res.status).toBe(400)
      expect((await login(EMAIL, OLD_PASSWORD)).status).toBe(200)
    })

    it('rejects a bogus token and a too-short password', async () => {
      expect((await request(app).post('/api/auth/reset-password').send({ token: 'bogus', password: NEW_PASSWORD })).status).toBe(400)

      await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      const token = tokenFromLastEmail()
      const short = await request(app).post('/api/auth/reset-password').send({ token, password: '123' })
      expect(short.status).toBe(400)
      // The token was not used up by the failed attempt
      expect((await request(app).post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD })).status).toBe(200)
    })

    it('logs out existing sessions', async () => {
      const agent = request.agent(app)
      expect((await agent.post('/api/auth/login').send({ email: EMAIL, password: OLD_PASSWORD })).status).toBe(200)
      expect((await agent.get('/api/auth/status')).body.authenticated).toBe(true)

      await request(app).post('/api/auth/forgot-password').send({ email: EMAIL })
      await request(app).post('/api/auth/reset-password').send({ token: tokenFromLastEmail(), password: NEW_PASSWORD })

      expect((await agent.get('/api/auth/status')).body.authenticated).toBe(false)
    })
  })

  describe('POST /api/auth/change-password', () => {
    it('requires a signed-in user', async () => {
      const res = await request(app).post('/api/auth/change-password')
        .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
      expect(res.status).toBe(401)
    })

    it('rejects a wrong current password', async () => {
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email: EMAIL, password: OLD_PASSWORD })
      const res = await agent.post('/api/auth/change-password')
        .send({ currentPassword: 'wrong-password', newPassword: NEW_PASSWORD })
      expect(res.status).toBe(400)
      expect((await login(EMAIL, OLD_PASSWORD)).status).toBe(200)
    })

    it('changes the password, keeps this session and ends the others', async () => {
      const agent = request.agent(app)
      const other = request.agent(app)
      await agent.post('/api/auth/login').send({ email: EMAIL, password: OLD_PASSWORD })
      await other.post('/api/auth/login').send({ email: EMAIL, password: OLD_PASSWORD })

      const res = await agent.post('/api/auth/change-password')
        .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD })
      expect(res.status).toBe(200)
      expect(res.body.user.hasPassword).toBe(true)

      expect((await agent.get('/api/auth/status')).body.authenticated).toBe(true)
      expect((await other.get('/api/auth/status')).body.authenticated).toBe(false)
      expect((await login(EMAIL, NEW_PASSWORD)).status).toBe(200)
    })

    it('lets a Google-only account set a password without a current one', async () => {
      // Simulate a Google-only account: register (to get a session), then blank the
      // password hash and set a google_id, as createGoogleUser would have.
      const agent = request.agent(app)
      await agent.post('/api/auth/register')
        .send({ username: 'pwreset-google', email: GOOGLE_EMAIL, password: 'temp-pass', displayName: 'Google User' })
      await db().run("UPDATE users SET password_hash = '', google_id = 'g-reset-test' WHERE email = $1", [GOOGLE_EMAIL])

      expect((await agent.get('/api/auth/status')).body.user.hasPassword).toBe(false)

      const res = await agent.post('/api/auth/change-password').send({ newPassword: NEW_PASSWORD })
      expect(res.status).toBe(200)
      expect(res.body.user.hasPassword).toBe(true)
      expect((await login(GOOGLE_EMAIL, NEW_PASSWORD)).status).toBe(200)

      // Google link is untouched
      const row = await db().get<{ google_id: string }>('SELECT google_id FROM users WHERE email = $1', [GOOGLE_EMAIL])
      expect(row?.google_id).toBe('g-reset-test')
    })
  })

  describe('first Google sign-in for an existing password account', () => {
    const getRow = () => db().get<UserRow>('SELECT * FROM users WHERE email = $1', [EMAIL])

    it('links Google, clears the unverified password and ends old sessions', async () => {
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email: EMAIL, password: OLD_PASSWORD })

      const linked = await authService.linkGoogleToExistingUser((await getRow())!, 'g-link-test')
      expect(linked.google_id).toBe('g-link-test')

      const row = (await getRow())!
      expect(row.google_id).toBe('g-link-test')
      expect(row.password_hash).toBe('')
      expect((await login(EMAIL, OLD_PASSWORD)).status).toBe(401)
      expect((await agent.get('/api/auth/status')).body.authenticated).toBe(false)
    })

    it('leaves an already-linked account alone on later Google sign-ins', async () => {
      // googleSignIn (used by the Google strategy) only links when google_id is empty
      await db().run("UPDATE users SET google_id = 'g-already' WHERE email = $1", [EMAIL])
      const row = await authService.googleSignIn({ email: EMAIL, googleId: 'g-already', displayName: 'Google Name' })
      expect(row.google_id).toBe('g-already')
      expect(row.password_hash).not.toBe('')
      expect((await login(EMAIL, OLD_PASSWORD)).status).toBe(200)
    })
  })
})
