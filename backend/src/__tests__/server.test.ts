import { getUploadsDir } from '../services/imageService'
import request from 'supertest'
import { promises as fs } from 'fs'
import { join } from 'path'
import { app } from '../index'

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