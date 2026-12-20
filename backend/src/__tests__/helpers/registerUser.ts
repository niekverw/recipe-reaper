import { randomBytes } from 'crypto'
import request from 'supertest'
import { app } from '../../index'

export const TEST_PASSWORD = 'password1'

/** A unique, valid username for tests (`t-` + random hex). */
export const uniqueUsername = () => `t-${randomBytes(5).toString('hex')}`

/**
 * Register through the API and return the logged-in agent plus the created user.
 * Username defaults to a unique random one; email and displayName are optional.
 */
export async function registerUser(opts: { username?: string; email?: string; displayName?: string; password?: string } = {}) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/register').send({
    username: opts.username ?? uniqueUsername(),
    password: opts.password ?? TEST_PASSWORD,
    email: opts.email,
    displayName: opts.displayName
  })
  expect(res.status).toBe(201)
  return { agent, user: res.body.user }
}
