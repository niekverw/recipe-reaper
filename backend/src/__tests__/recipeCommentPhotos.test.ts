// @ts-nocheck
import request from 'supertest'
import express from 'express'
import sharp from 'sharp'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { recipeRoutes } from '../routes/recipes'
import { commentRoutes } from '../routes/comments'
import { recipeModel } from '../models/recipeModel'
import { Client } from 'pg'
import { pgConfig } from '../../scripts/db-config'
import { PostgreSQLDatabase } from '../models/database-pg'
import { getCommentPhotosDir, commentPhotoPath } from '../services/commentPhotoService'
import { getUploadsDir } from '../services/imageService'

const USERS = {
  owner: { id: 'cp-owner', householdId: 'cp-h1' },
  mate: { id: 'cp-mate', householdId: 'cp-h1' },
  friend: { id: 'cp-friend', householdId: 'cp-h2' },
  stranger: { id: 'cp-stranger', householdId: 'cp-h4' }
}
const app = express()
app.use(express.json())
app.use((req: any, _res, next) => {
  const u = USERS[req.header('x-user') as string]
  if (u) req.user = u
  next()
})
app.use('/api/recipes', recipeRoutes)
app.use('/api/comments', commentRoutes)
app.use((error: any, _req: any, res: any, _next: any) => {
  res.status(error.statusCode || error.status || 500).json({ error: { message: error.message } })
})

const db = () => PostgreSQLDatabase.getInstance()
const as = (req: request.Test, who?: string) => (who ? req.set('x-user', who) : req)

let photo: Buffer
const photoFiles = () => (existsSync(getCommentPhotosDir()) ? readdirSync(getCommentPhotosDir()) : [])

// text and/or photo; sends multipart when there is a photo
const post = (id: string, who: string | undefined, body?: string, file: Buffer | null = null, name = 'dish.png') => {
  const req = as(request(app).post(`/api/recipes/${id}/comments`), who)
  if (!file) return req.send({ body })
  if (body !== undefined) req.field('body', body)
  return req.attach('photo', file, name)
}

async function wipe() {
  await db().run(`DELETE FROM recipes WHERE user_id LIKE 'cp-%' OR name LIKE 'PhotoTest %'`)
  await db().run(`DELETE FROM household_friendships WHERE id LIKE 'cp-f-%'`)
  await db().run(`UPDATE users SET household_id = NULL WHERE id LIKE 'cp-%'`)
  await db().run(`DELETE FROM households WHERE id LIKE 'cp-h%'`)
  await db().run(`DELETE FROM users WHERE id LIKE 'cp-%'`)
}
async function resetWorld() {
  await wipe()
  for (const h of ['cp-h1', 'cp-h2', 'cp-h4']) {
    await db().run(`INSERT INTO households (id, name, invite_code, created_by) VALUES ($1, $2, $1 || '-code', 'test-user-id')`, [h, `House ${h}`])
  }
  const home = { 'cp-owner': 'cp-h1', 'cp-mate': 'cp-h1', 'cp-friend': 'cp-h2', 'cp-stranger': 'cp-h4' }
  for (const [id, h] of Object.entries(home)) {
    await db().run(
      `INSERT INTO users (id, email, password_hash, display_name, google_id, username, household_id)
       VALUES ($1, $1 || '@example.com', 'x', $1 || ' Display', $1, $1, $2)`, [id, h])
  }
  await setFriendship(true)
}
async function setFriendship(on: boolean) {
  await db().run(`DELETE FROM household_friendships WHERE id = 'cp-f-1'`)
  if (on) {
    await db().run(`INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household)
      VALUES ('cp-f-1', 'cp-h1', 'cp-h2', 'accepted', 'cp-h1')`)
  }
}
const makeRecipe = (visibility = 'friends') =>
  recipeModel.create({
    name: `PhotoTest ${Math.random().toString(36).slice(2, 8)}`, description: 'd', ingredients: ['1 cup flour'],
    instructions: ['mix'], language: 'en', visibility, userId: 'cp-owner', householdId: 'cp-h1'
  })

describe('comment photos', () => {
  beforeAll(async () => {
    // a JPEG with EXIF (incl. a GPS-ish IFD0 field) to check metadata is stripped
    photo = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#c33' } })
      .withExif({ IFD0: { Copyright: 'secret-location-tag' } }).jpeg().toBuffer()
  })
  beforeEach(resetWorld)
  afterAll(wipe)

  it('creates with text only, photo only, or both; rejects neither', async () => {
    const r = await makeRecipe()
    const text = await post(r.id, 'owner', 'hi')
    expect(text.status).toBe(201)
    expect(text.body.comment.imageUrl).toBeUndefined()

    const only = await post(r.id, 'owner', undefined, photo)
    expect(only.status).toBe(201)
    expect(only.body.comment.body).toBe('')
    expect(only.body.comment.imageUrl).toBe(`/api/comments/${only.body.comment.id}/image`)

    const both = await post(r.id, 'friend', 'Made this tonight', photo, 'dish.jpg')
    expect(both.status).toBe(201)
    expect(both.body.comment).toMatchObject({ body: 'Made this tonight', imageUrl: expect.stringContaining('/image') })

    expect((await post(r.id, 'owner', '   ')).status).toBe(400)
    expect((await post(r.id, 'owner', '  ', null)).status).toBe(400)
    expect((await post(r.id, 'owner', 'x'.repeat(1001), photo)).status).toBe(400)
    expect((await post(r.id, 'owner', 'x'.repeat(1001))).status).toBe(400)
    // a file that is not an image is a 400 and stores nothing
    const before = photoFiles().length
    expect((await post(r.id, 'owner', 'bad', Buffer.from('not an image'), 'x.png')).status).toBe(400)
    expect(photoFiles().length).toBe(before)
    // a text file is rejected outright, not silently dropped (no comment is created either)
    const txt = await post(r.id, 'owner', 'with text', Buffer.from('just text'), 'notes.txt')
    expect(txt.status).toBe(400)
    expect(txt.body.error.message).toBe('Only photos can be attached')
    expect(photoFiles().length).toBe(before)
    expect((await as(request(app).get(`/api/recipes/${r.id}/comments`), 'mate')).body.comments.map((c: any) => c.body)).not.toContain('with text')

    const listed = await as(request(app).get(`/api/recipes/${r.id}/comments`), 'mate')
    expect(listed.body.comments.filter((c: any) => c.imageUrl)).toHaveLength(2)
  })

  it('rejects a decompression bomb with 400 and stores nothing', async () => {
    const r = await makeRecipe()
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: '#fff' } }).png().toBuffer()
    const before = photoFiles().length
    expect((await post(r.id, 'owner', 'big', bomb)).status).toBe(400)
    expect(photoFiles().length).toBe(before)
  })

  it('limits photo comments per user (429) but not text comments', async () => {
    const r = await makeRecipe()
    process.env.COMMENT_PHOTO_LIMIT = '2'
    try {
      expect((await post(r.id, 'mate', undefined, photo)).status).toBe(201)
      expect((await post(r.id, 'mate', undefined, photo)).status).toBe(201)
      const limited = await post(r.id, 'mate', undefined, photo)
      expect(limited.status).toBe(429)
      expect(limited.body.error.message).toMatch(/too many photo comments/i)
      expect((await post(r.id, 'mate', 'text only')).status).toBe(201)
      expect((await post(r.id, 'friend', undefined, photo)).status).toBe(201)
    } finally {
      delete process.env.COMMENT_PHOTO_LIMIT
    }
  })

  it('stores a resized JPEG without metadata, outside the uploads folder', async () => {
    const r = await makeRecipe()
    const res = await post(r.id, 'owner', undefined, photo)
    const row = await db().get('SELECT image_id FROM recipe_comments WHERE id = $1', [res.body.comment.id])
    const path = commentPhotoPath(row.image_id)
    expect(path.startsWith(getUploadsDir())).toBe(false)
    expect(readdirSync(getUploadsDir()).some(f => f.startsWith(row.image_id))).toBe(false)
    const meta = await sharp(path).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(1600)
    expect(meta.exif).toBeUndefined()
    expect(readFileSync(path).includes('secret-location-tag')).toBe(false)
  })

  describe('who can fetch the image', () => {
    const get = (id: string, who?: string) => as(request(app).get(`/api/comments/${id}/image`), who)

    it('household member and friend get it with private cache headers; others do not', async () => {
      const r = await makeRecipe()
      const id = (await post(r.id, 'owner', 'x', photo)).body.comment.id
      for (const who of ['owner', 'mate', 'friend']) {
        const res = await get(id, who)
        expect(res.status).toBe(200)
        expect(res.headers['content-type']).toMatch(/image\/jpeg/)
        expect(res.headers['cache-control']).toMatch(/private/)
        expect(res.headers['cache-control']).not.toMatch(/public/)
      }
      expect((await get(id, 'stranger')).status).toBe(404)
      expect((await get(id)).status).toBe(401)
      expect((await get('nope', 'owner')).status).toBe(404)
      await setFriendship(false)
      expect((await get(id, 'friend')).status).toBe(404)
      expect((await get(id, 'mate')).status).toBe(200)
    })

    it('a comment without a photo has no image', async () => {
      const r = await makeRecipe()
      const id = (await post(r.id, 'owner', 'text')).body.comment.id
      expect((await get(id, 'owner')).status).toBe(404)
    })

    it('a private recipe hides the photo from friends', async () => {
      const r = await makeRecipe('household')
      const id = (await post(r.id, 'owner', 'x', photo)).body.comment.id
      expect((await get(id, 'friend')).status).toBe(404)
    })
  })

  describe('removing files', () => {
    it('deleting a comment deletes its photo', async () => {
      const r = await makeRecipe()
      const c = (await post(r.id, 'friend', 'x', photo)).body.comment
      const { image_id } = await db().get('SELECT image_id FROM recipe_comments WHERE id = $1', [c.id])
      expect(existsSync(commentPhotoPath(image_id))).toBe(true)
      expect((await as(request(app).delete(`/api/comments/${c.id}`), 'owner')).status).toBe(204)
      expect(existsSync(commentPhotoPath(image_id))).toBe(false)
    })

    it('deleting a recipe deletes the photos of its comments', async () => {
      const r = await makeRecipe()
      const c = (await post(r.id, 'friend', undefined, photo)).body.comment
      const { image_id } = await db().get('SELECT image_id FROM recipe_comments WHERE id = $1', [c.id])
      await recipeModel.delete(r.id)
      expect(existsSync(commentPhotoPath(image_id))).toBe(false)
    })
  })

  describe('feed', () => {
    const feed = who => as(request(app).get('/api/recipes?scope=feed'), who)

    it('a newest photo comment makes a photo post; a later text comment does not', async () => {
      const r = await makeRecipe()
      const c = (await post(r.id, 'friend', 'Made this tonight', photo)).body.comment
      let item = (await feed('owner')).body.recipes.find((x: any) => x.id === r.id)
      expect(item.lastActivityType).toBe('comment_photo')
      expect(item.lastActivityUsername).toBe('cp-friend')
      expect(item.latestPhoto).toEqual({
        commentId: c.id, username: 'cp-friend', displayName: 'cp-friend Display', body: 'Made this tonight',
        imageUrl: `/api/comments/${c.id}/image`, createdAt: expect.any(String)
      })
      expect(item.latestComments[0].imageUrl).toBe(`/api/comments/${c.id}/image`)

      await new Promise(r => setTimeout(r, 15))
      await post(r.id, 'owner', 'looks great')
      item = (await feed('owner')).body.recipes.find((x: any) => x.id === r.id)
      expect(item.lastActivityType).toBe('comment')
      expect(item.latestPhoto).toBeUndefined()
      expect(item.latestComments[0].imageUrl).toBeDefined()
    })
  })

  describe('migration', () => {
    const file = readFileSync(join(__dirname, '../../migrations/20261219_09_comment_photos.sql'), 'utf8')
    // The file is atomic by itself (BEGIN/COMMIT); this test already runs in its own transaction, so strip those lines
    const sql = file.replace(/^(BEGIN|COMMIT);$/gm, '')
    it('is wrapped in BEGIN/COMMIT', () => {
      expect(file).toMatch(/^BEGIN;$/m)
      expect(file.trim().endsWith('COMMIT;')).toBe(true)
    })
    const OLD = `CHECK (char_length(body) BETWEEN 1 AND 1000)`

    it('upgrades the old schema, keeps rows, and is safe to repeat', async () => {
      const client = new Client(pgConfig())
      await client.connect()
      try {
        await client.query('BEGIN')
        await client.query('DROP TABLE recipe_comments CASCADE')
        await client.query(`CREATE TABLE recipe_comments (
          id TEXT PRIMARY KEY, recipe_id TEXT NOT NULL, user_id TEXT NOT NULL,
          body TEXT NOT NULL ${OLD}, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
        await client.query(`INSERT INTO recipe_comments (id, recipe_id, user_id, body) VALUES ('old', 'r', 'u', 'kept')`)
        await client.query(sql)
        await client.query(sql)
        expect((await client.query(`SELECT body, image_id FROM recipe_comments`)).rows).toEqual([{ body: 'kept', image_id: null }])
        await client.query(`INSERT INTO recipe_comments (id, recipe_id, user_id, body, image_id) VALUES ('p', 'r', 'u', '', 'img')`)
        await expect(client.query(`INSERT INTO recipe_comments (id, recipe_id, user_id, body) VALUES ('e', 'r', 'u', '')`)).rejects.toThrow()
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })
  })
})
