import { promises as fs } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import request from 'supertest'
import { app } from '../index'
import { imageService, isValidImageFilename } from '../services/imageService'
import { recipeModel } from '../models/recipeModel'
import { PostgreSQLDatabase } from '../models/database-pg'

describe('image deletion hardening', () => {
  const uploads = join(process.cwd(), 'data', 'uploads')

  it('whitelists only generated filenames', () => {
    const id = randomUUID()
    for (const ok of [`${id}.jpg`, `${id}_small.jpg`, `${id}_medium.webp`, `${id}.webp`]) {
      expect(isValidImageFilename(ok)).toBe(true)
    }
    for (const bad of ['../../backend/.env', '..%2F..%2F.env', 'a.jpg', `${id}.png`, `${id}.jpg/../x`, `x/${id}.jpg`, '', undefined]) {
      expect(isValidImageFilename(bad as any)).toBe(false)
    }
  })

  it('imageService.deleteImage rejects traversal and leaves target file intact', async () => {
    await fs.mkdir(uploads, { recursive: true })
    const victim = join(uploads, '..', `victim-${randomUUID()}.txt`)
    await fs.writeFile(victim, 'keep')
    try {
      await expect(imageService.deleteImage(`../${victim.split('/').pop()}`)).rejects.toThrow()
      await expect(fs.readFile(victim, 'utf8')).resolves.toBe('keep')
    } finally {
      await fs.unlink(victim).catch(() => {})
    }
  })

  it('DELETE with encoded traversal payload returns 400 and deletes nothing', async () => {
    const victim = join(process.cwd(), `victim-${randomUUID()}.txt`)
    await fs.writeFile(victim, 'keep')
    try {
      const payload = encodeURIComponent(`../../${victim.split('/').slice(-2).join('/')}`)
      await request(app).delete(`/api/recipes/delete-image/${payload}`).expect(400)
      await request(app).delete('/api/recipes/delete-image/..%2F..%2Fbackend%2F.env').expect(400)
      await expect(fs.readFile(victim, 'utf8')).resolves.toBe('keep')
    } finally {
      await fs.unlink(victim).catch(() => {})
    }
  })

  it('refuses to delete an image referenced by a recipe the caller cannot edit', async () => {
    const db = PostgreSQLDatabase.getInstance()
    await db.run(`INSERT INTO users (id, email, password_hash, display_name, google_id, username)
      VALUES ('img-owner', 'img-owner@example.com', 'x', 'img-owner', 'img-owner', 'img-owner') ON CONFLICT (id) DO NOTHING`)
    const base = randomUUID()
    await fs.mkdir(uploads, { recursive: true })
    const file = join(uploads, `${base}.jpg`)
    await fs.writeFile(file, 'img')
    const recipe = await recipeModel.create({
      name: 'Has image', description: 'd', ingredients: ['1 cup flour'], instructions: ['mix'],
      visibility: 'public', userId: 'img-owner', image: `/uploads/${base}.jpg`
    } as any)
    try {
      // test env has no signed-in user -> canEdit false
      await request(app).delete(`/api/recipes/delete-image/${base}.jpg`).expect(403)
      await expect(fs.stat(file)).resolves.toBeTruthy()
    } finally {
      await recipeModel.delete(recipe.id).catch(() => {})
      await fs.unlink(file).catch(() => {})
    }
  })
})
