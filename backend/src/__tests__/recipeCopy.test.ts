// @ts-nocheck
import request from 'supertest'
import express from 'express'

jest.mock('../services/recipeEnhancementService', () => ({
  recipeEnhancementService: {
    enhanceRecipe: jest.fn().mockResolvedValue({
      cookingTips: ['tip'], traditionalNotes: 'bg', modernVariations: [], troubleshooting: [],
      servingSuggestions: [], storageNotes: ''
    })
  }
}))

import { recipeRoutes } from '../routes/recipes'
import { recipeModel } from '../models/recipeModel'
import { PostgreSQLDatabase } from '../models/database-pg'
const { recipeEnhancementService } = require('../services/recipeEnhancementService')

// Test-only auth: the acting user comes from the x-user header
const USERS = {
  owner: { id: 'cp-owner', householdId: 'cp-house' },
  mate: { id: 'cp-mate', householdId: 'cp-house' },
  stranger: { id: 'cp-stranger' }
}
const app = express()
app.use(express.json())
app.use((req: any, _res, next) => {
  const u = USERS[req.header('x-user') as string]
  if (u) req.user = u
  next()
})
app.use('/api/recipes', recipeRoutes)
app.use((error: any, _req: any, res: any, _next: any) => {
  res.status(error.statusCode || error.status || 500).json({ error: { message: error.message } })
})

const db = () => PostgreSQLDatabase.getInstance()
const created: string[] = []

async function makeSource(over: any = {}) {
  const r = await recipeModel.create({
    name: 'Copy Source ' + Math.random().toString(36).slice(2),
    description: 'desc',
    ingredients: ['1 cup flour'],
    instructions: ['mix'],
    tags: ['dinner'],
    language: 'nl',
    sourceUrl: 'https://example.com/r',
    image: '/uploads/abc.jpg',
    imageSizes: {
      small: { url: '/uploads/abc_small.jpg', width: 1, height: 1 },
      medium: { url: '/uploads/abc_medium.jpg', width: 2, height: 2 },
      large: { url: '/uploads/abc.jpg', width: 3, height: 3 }
    },
    blurDataUrl: 'data:image/jpeg;base64,AAA',
    originalScrapedData: '{"a":1}',
    originalTextInput: 'orig text',
    importAdditionalContext: 'ctx',
    visibility: 'household',
    userId: 'cp-owner',
    householdId: 'cp-house',
    ...over
  })
  created.push(r.id)
  return r
}

describe('recipe copy / enhance permissions', () => {
  beforeAll(async () => {
    await db().run(`INSERT INTO households (id, name, invite_code, created_by)
      VALUES ('cp-house', 'cp', 'cp-code', 'test-user-id') ON CONFLICT (id) DO NOTHING`)
    for (const id of ['cp-owner', 'cp-mate', 'cp-stranger']) {
      await db().run(
        `INSERT INTO users (id, email, password_hash, display_name, google_id, username)
         VALUES ($1, $1 || '@example.com', 'x', $1, $1, $1) ON CONFLICT (id) DO NOTHING`, [id])
    }
    await db().run(`UPDATE users SET household_id = 'cp-house' WHERE id IN ('cp-owner','cp-mate')`)
  })

  afterAll(async () => {
    await db().run('DELETE FROM recipes WHERE id = ANY($1)', [created])
    await db().run(`DELETE FROM recipes WHERE user_id IN ('cp-owner','cp-mate','cp-stranger')`)
    await db().run(`UPDATE users SET household_id = NULL WHERE id IN ('cp-owner','cp-mate')`)
    await db().run(`DELETE FROM households WHERE id = 'cp-house'`)
    await db().run(`DELETE FROM users WHERE id IN ('cp-owner','cp-mate','cp-stranger')`)
  })

  it('copies all fields, appends " (Copy)" for own recipes and sets copiedFrom', async () => {
    const src = await makeSource()
    await recipeModel.updateAiEnhancedNotes(src.id, JSON.stringify({ v: 2, keyTips: ['x'], generatedAt: '2026-01-01T00:00:00.000Z' }))
    const res = await request(app).post(`/api/recipes/${src.id}/copy`).set('x-user', 'owner').send({ householdId: 'cp-house' }).expect(201)
    const copy = await recipeModel.findById(res.body.recipe.id, 'cp-owner', 'cp-house') // as its owner: raw import fields are editors-only
    created.push(copy.id)
    expect(copy.name).toBe(`${src.name} (Copy)`)
    expect(copy).toMatchObject({
      description: 'desc', language: 'nl', sourceUrl: 'https://example.com/r', tags: ['dinner'],
      image: '/uploads/abc.jpg', blurDataUrl: 'data:image/jpeg;base64,AAA',
      originalScrapedData: '{"a":1}', originalTextInput: 'orig text', importAdditionalContext: 'ctx',
      visibility: 'household', userId: 'cp-owner', householdId: 'cp-house', copiedFrom: src.id, copiedFromName: src.name
    })
    expect(copy.imageSizes).toEqual(src.imageSizes)
    expect(JSON.parse(copy.aiEnhancedNotes).keyTips).toEqual(['x'])
  })

  it('household member copy also gets the suffix', async () => {
    const src = await makeSource()
    const res = await request(app).post(`/api/recipes/${src.id}/copy`).set('x-user', 'mate').send({}).expect(201)
    created.push(res.body.recipe.id)
    expect(res.body.recipe.name).toBe(`${src.name} (Copy)`)
    expect(res.body.recipe.userId).toBe('cp-mate')
  })

  it("keeps the original name when copying someone else's public recipe", async () => {
    const src = await makeSource({ visibility: 'public', householdId: undefined })
    const res = await request(app).post(`/api/recipes/${src.id}/copy`).set('x-user', 'stranger').send({}).expect(201)
    created.push(res.body.recipe.id)
    expect(res.body.recipe.name).toBe(src.name)
    expect(res.body.recipe.visibility).toBe('household')
  })

  it('refuses to copy a private recipe of someone else (even when neither has a household)', async () => {
    const src = await makeSource({ householdId: undefined })
    await request(app).post(`/api/recipes/${src.id}/copy`).set('x-user', 'stranger').send({}).expect(403)
  })

  it('deleting an original with copies works and nulls copied_from', async () => {
    const src = await makeSource({ visibility: 'public' })
    const res = await request(app).post(`/api/recipes/${src.id}/copy`).set('x-user', 'stranger').send({}).expect(201)
    created.push(res.body.recipe.id)
    await request(app).delete(`/api/recipes/${src.id}`).set('x-user', 'owner').expect(204)
    const copy = await recipeModel.findById(res.body.recipe.id, 'cp-owner', 'cp-house') // as its owner: raw import fields are editors-only
    expect(copy).toBeTruthy()
    expect(copy.copiedFrom).toBeUndefined()
    expect(copy.copiedFromName).toBeUndefined()
  })

  it('enhance: 403 for a non-editor, works for editor and stores generatedAt', async () => {
    const src = await makeSource({ visibility: 'public' })
    recipeEnhancementService.enhanceRecipe.mockClear()
    await request(app).post(`/api/recipes/${src.id}/enhance`).set('x-user', 'stranger').expect(403)
    expect(recipeEnhancementService.enhanceRecipe).not.toHaveBeenCalled()
    expect((await recipeModel.findById(src.id)).aiEnhancedNotes).toBeFalsy()

    const ok = await request(app).post(`/api/recipes/${src.id}/enhance`).set('x-user', 'mate').expect(200)
    const notes = JSON.parse(ok.body.recipe.aiEnhancedNotes)
    expect(notes.keyTips).toEqual(['tip'])
    expect(Number.isNaN(Date.parse(notes.generatedAt))).toBe(false)
  })
})
