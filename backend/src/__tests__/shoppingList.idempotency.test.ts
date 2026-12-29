import request from 'supertest'
import { createHash, randomUUID } from 'crypto'
import { app } from '../index'
import { PostgreSQLDatabase } from '../models/database-pg'

async function register(tag: string) {
  const agent = request.agent(app)
  const email = `sl-${tag}@email.com`
  const db = PostgreSQLDatabase.getInstance()
  await db.run('DELETE FROM shopping_lists WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [email])
  await db.run('DELETE FROM shopping_list_ops WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [email])
  await db.run('DELETE FROM users WHERE email = $1', [email])
  const res = await agent.post('/api/auth/register').send({ username: 'sl-' + createHash('md5').update(tag).digest('hex').slice(0, 10), displayName: tag, email, password: 'password' })
  expect(res.status).toBe(201)
  const row = await db.get<{ id: string }>('SELECT id FROM users WHERE email = $1', [email])
  return { agent, id: row!.id, email }
}

describe('Shopping list idempotency & routes', () => {
  let a: Awaited<ReturnType<typeof register>>
  let b: Awaited<ReturnType<typeof register>>
  const db = () => PostgreSQLDatabase.getInstance()

  beforeEach(async () => {
    a = await register('a')
    b = await register('b')
  })

  afterAll(async () => {
    for (const e of ['sl-a@email.com', 'sl-b@email.com']) {
      await db().run('DELETE FROM shopping_lists WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [e])
      await db().run('DELETE FROM shopping_list_ops WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [e])
      await db().run('DELETE FROM users WHERE email = $1', [e])
    }
  })

  it('uses clientId as the row id for a single new row', async () => {
    const clientId = randomUUID()
    const res = await a.agent.post('/api/shopping-list').send({ ingredients: ['2 apples'], clientId }).expect(201)
    expect(res.body.items[0].id).toBe(clientId)
    const list = await a.agent.get('/api/shopping-list').expect(200)
    expect(list.body.map((i: any) => i.id)).toContain(clientId)
  })

  it('rejects an invalid clientId or Idempotency-Key', async () => {
    await a.agent.post('/api/shopping-list').send({ ingredients: ['2 apples'], clientId: 'nope' }).expect(400)
    await a.agent.post('/api/shopping-list').set('Idempotency-Key', 'nope').send({ ingredients: ['2 apples'] }).expect(400)
  })

  it('ignores clientId when merged into an existing row', async () => {
    const first = await a.agent.post('/api/shopping-list').send({ ingredients: ['2 apples'] }).expect(201)
    const clientId = randomUUID()
    const res = await a.agent.post('/api/shopping-list').send({ ingredients: ['3 apples'], clientId }).expect(201)
    expect(res.body.items[0].id).toBe(first.body.items[0].id)
    expect(res.body.items[0].id).not.toBe(clientId)
    expect(res.body.idMap).toEqual({ [clientId]: first.body.items[0].id })
  })

  it('adds up only equal units, one line per request', async () => {
    for (const line of [
      '200 g butter', '1 tbsp butter', '1 kg sugar', '50 g sugar',
      '100g butter', '2 tablespoons butter', 'flour', '200 g flour',
      '1-2 onions', '1 onions',
    ]) {
      await a.agent.post('/api/shopping-list').send({ ingredients: [line], clientId: randomUUID() }).expect(201)
    }
    const list = await a.agent.get('/api/shopping-list').expect(200)
    expect(list.body.map((i: any) => i.ingredient).sort()).toEqual([
      '1 kg sugar', '1 onions', '1-2 onions', '200 g flour', '3 tablespoon butter', '300 gram butter', '50 g sugar', 'flour',
    ])
  })

  it('maps the clientId of a skipped duplicate to the existing row', async () => {
    const first = await a.agent.post('/api/shopping-list').send({ ingredients: ['salt'] }).expect(201)
    const clientId = randomUUID()
    const res = await a.agent.post('/api/shopping-list').send({ ingredients: ['salt'], clientId }).expect(201)
    expect(res.body.skipped).toBe(1)
    expect(res.body.idMap).toEqual({ [clientId]: first.body.items[0].id })
  })

  it('idMap is stored with the idempotent response and identity-maps a new row', async () => {
    const clientId = randomUUID()
    const key = randomUUID()
    const r1 = await a.agent.post('/api/shopping-list').set('Idempotency-Key', key).send({ ingredients: ['2 apples'], clientId }).expect(201)
    const r2 = await a.agent.post('/api/shopping-list').set('Idempotency-Key', key).send({ ingredients: ['2 apples'], clientId }).expect(201)
    expect(r1.body.idMap).toEqual({ [clientId]: clientId })
    expect(r2.body.idMap).toEqual(r1.body.idMap)
  })

  it('repeated Idempotency-Key does not re-apply and returns the same response', async () => {
    const key = randomUUID()
    await a.agent.post('/api/shopping-list').send({ ingredients: ['2 apples'] }).expect(201)
    const r1 = await a.agent.post('/api/shopping-list').set('Idempotency-Key', key).send({ ingredients: ['3 apples'] }).expect(201)
    const r2 = await a.agent.post('/api/shopping-list').set('Idempotency-Key', key).send({ ingredients: ['3 apples'] }).expect(201)
    expect(r2.body).toEqual(r1.body)
    const list = await a.agent.get('/api/shopping-list').expect(200)
    expect(list.body).toHaveLength(1)
    expect(list.body[0].quantity).toBe(r1.body.items[0].quantity)
    const r3 = await a.agent.post('/api/shopping-list').send({ ingredients: ['3 apples'] }).expect(201)
    expect(r3.body.items[0].quantity).not.toBe(r1.body.items[0].quantity)
  })

  it('isolates the same key between users', async () => {
    const key = randomUUID()
    await a.agent.post('/api/shopping-list').set('Idempotency-Key', key).send({ ingredients: ['2 apples'] }).expect(201)
    const rb = await b.agent.post('/api/shopping-list').set('Idempotency-Key', key).send({ ingredients: ['5 pears'] }).expect(201)
    expect(rb.body.items[0].ingredient).toMatch(/pear/)
    const lb = await b.agent.get('/api/shopping-list').expect(200)
    expect(lb.body).toHaveLength(1)
  })

  it('PUT sets absolute isCompleted; DELETE of a missing id is 404', async () => {
    const add = await a.agent.post('/api/shopping-list').send({ ingredients: ['2 apples'] }).expect(201)
    const id = add.body.items[0].id
    await a.agent.put(`/api/shopping-list/${id}`).send({ isCompleted: true }).expect(200)
    const again = await a.agent.put(`/api/shopping-list/${id}`).send({ isCompleted: true }).expect(200)
    expect(again.body.isCompleted).toBe(true)
    await a.agent.delete(`/api/shopping-list/${id}`).expect(200)
    await a.agent.delete(`/api/shopping-list/${id}`).expect(404)
  })

  it('DELETE /completed is not shadowed by /:id and clears only the caller\'s list', async () => {
    const ra = await a.agent.post('/api/shopping-list').send({ ingredients: ['2 apples', '1 kg flour'] }).expect(201)
    const rb = await b.agent.post('/api/shopping-list').send({ ingredients: ['4 pears'] }).expect(201)
    await a.agent.put(`/api/shopping-list/${ra.body.items[0].id}`).send({ isCompleted: true }).expect(200)
    await b.agent.put(`/api/shopping-list/${rb.body.items[0].id}`).send({ isCompleted: true }).expect(200)
    const res = await a.agent.delete('/api/shopping-list/completed').expect(200)
    expect(res.body.message).toMatch(/Cleared 1 /)
    expect((await a.agent.get('/api/shopping-list')).body).toHaveLength(1)
    expect((await b.agent.get('/api/shopping-list')).body).toHaveLength(1)
  })

  it('DELETE /completed is household-scoped', async () => {
    const hid = `sl-test-hh-${randomUUID()}`
    await db().run('INSERT INTO households (id, name, invite_code, created_by) VALUES ($1, $2, $3, $4)', [hid, 'HH', hid, a.id])
    await db().run('UPDATE users SET household_id = $1 WHERE id IN ($2, $3)', [hid, a.id, b.id])
    try {
      const ra = await a.agent.post('/api/shopping-list').send({ ingredients: ['2 apples'] }).expect(201)
      const rb = await b.agent.post('/api/shopping-list').send({ ingredients: ['4 pears'] }).expect(201)
      await a.agent.put(`/api/shopping-list/${ra.body.items[0].id}`).send({ isCompleted: true }).expect(200)
      await b.agent.put(`/api/shopping-list/${rb.body.items[0].id}`).send({ isCompleted: true }).expect(200)
      const res = await a.agent.delete('/api/shopping-list/completed').expect(200)
      expect(res.body.message).toMatch(/Cleared 2 /)
    } finally {
      await db().run('DELETE FROM shopping_lists WHERE household_id = $1', [hid])
      await db().run('UPDATE users SET household_id = NULL WHERE id IN ($1, $2)', [a.id, b.id])
      await db().run('DELETE FROM households WHERE id = $1', [hid])
    }
  })
})
