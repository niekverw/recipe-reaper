import { getUploadsDir } from '../services/imageService'
import request from 'supertest'
import { promises as fs } from 'fs'
import { join } from 'path'
import { app } from '../index'
import { PostgreSQLDatabase } from '../models/database-pg'
import { registerUser } from './helpers/registerUser'

describe('Server Basic Tests', () => {
  describe('Health Check', () => {
    it('should respond with 200 and status ok', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200)

      expect(response.body).toEqual({
        status: 'ok',
        timestamp: expect.any(String)
      })
    })
  })

  describe('CORS', () => {
    it('should include CORS headers', async () => {
      const response = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:5173')
        .expect(200)

      expect(response.headers['access-control-allow-origin']).toBeDefined()
    })
  })

  describe('PWA cache headers', () => {
    it.each(['/sw.js', '/manifest.webmanifest', '/'])('serves %s with Cache-Control: no-cache', async (path) => {
      const response = await request(app).get(path).expect(200)
      expect(response.headers['cache-control']).toBe('no-cache')
    })

    it('serves SPA fallback routes, including the old /dashboard, with Cache-Control: no-cache', async () => {
      const response = await request(app).get('/dashboard').expect(200)
      expect(response.headers['cache-control']).toBe('no-cache')
    })
  })

  describe('SPA routes for friends', () => {
    it.each(['/social', '/social/friends/abc', '/f/0123456789abcdef'])('serves %s as the React app', async (path) => {
      const response = await request(app).get(path).expect(200)
      expect(response.headers['cache-control']).toBe('no-cache')
    })
  })

  it('serves /privacy as the React app (linked from outside, so it must open directly)', async () => {
    const response = await request(app).get('/privacy').expect(200)
    expect(response.headers['cache-control']).toBe('no-cache')
  })

  it('shortens a session that was stored with a longer lifetime than the current maximum', async () => {
    const { agent, user } = await registerUser()
    const day = 24 * 60 * 60 * 1000
    const db = PostgreSQLDatabase.getInstance()
    await db.run(
      `UPDATE session SET expire = now() + interval '1000 days',
         sess = jsonb_set(sess::jsonb, '{cookie,originalMaxAge}', to_jsonb($2::bigint))::text::json
       WHERE sess->'passport'->>'user' = $1`, [user.id, 1000 * day])
    const res = await agent.get('/api/auth/profile').expect(200)
    const expires = /Expires=([^;]+)/.exec(String(res.headers['set-cookie']))![1]
    expect(new Date(expires).getTime()).toBeLessThan(Date.now() + 466 * day)
    const row = await db.get<{ expire: Date }>(`SELECT expire FROM session WHERE sess->'passport'->>'user' = $1`, [user.id])
    expect(new Date(row!.expire).getTime()).toBeLessThan(Date.now() + 466 * day)
  })

  describe('/uploads caching', () => {
    it('serves uploaded files with private 30 day caching', async () => {
      const dir = getUploadsDir()
      const name = `test-cache-${Date.now()}.txt`
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(join(dir, name), 'x')
      try {
        const response = await request(app).get(`/uploads/${name}`).expect(200)
        expect(response.headers['cache-control']).toBe('private, max-age=2592000')
      } finally {
        await fs.rm(join(dir, name), { force: true })
      }
    })
  })

  describe('404 Handler', () => {
    it('should respond with 404 for unknown routes', async () => {
      const response = await request(app)
        .get('/unknown-route')
        .expect(404)

      // Non-API paths outside the SPA whitelist are rejected by the whitelist handler
      expect(response.text).toBe('Not Found')
    })

    it('should respond with JSON 404 for unknown API GET routes', async () => {
      const response = await request(app).get('/api/unknown-route').expect(404)
      expect(response.body).toEqual({ error: 'API route not found' })
    })

    it('should respond with JSON 404 for unknown non-GET routes', async () => {
      const response = await request(app).post('/unknown-route').expect(404)
      expect(response.body).toEqual({ error: 'Route not found' })
    })
  })

  describe('JSON Parsing', () => {
    it('should parse JSON requests', async () => {
      // This will test JSON parsing when we create a recipe endpoint
      const response = await request(app)
        .post('/api/recipes')
        .send({
          name: 'Test Recipe',
          description: 'Test Description',
          ingredients: ['1 cup flour'],
          instructions: ['Mix ingredients'],
          language: 'en'
        })

      // Should not error on JSON parsing, even if recipe creation fails
      expect(response.status).not.toBe(413) // Payload too large
      expect(response.status).not.toBe(400) // Bad JSON
    })
  })
})