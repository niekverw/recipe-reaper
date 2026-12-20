// @ts-nocheck
import request from 'supertest'
import express from 'express'

jest.mock('../services/recipeAiService', () => ({
  recipeAiService: { parseRecipeText: jest.fn(), parseRecipeFromImage: jest.fn() }
}))
jest.mock('../services/recipeEnhancementService', () => ({
  recipeEnhancementService: { enhanceRecipe: jest.fn() }
}))
jest.mock('../services/imageService', () => ({
  imageService: { toJpegIfHeic: jest.fn(async (b: Buffer) => b), storeImage: jest.fn().mockResolvedValue({ url: '/uploads/x.jpg' }), deleteImage: jest.fn() }
}))
jest.mock('../services/scraperService', () => ({ scraperService: { scrapeRecipe: jest.fn() } }))
jest.mock('../models/recipeModel', () => ({
  recipeModel: {
    findById: jest.fn().mockResolvedValue({
      id: 'r1', name: 'Soup', description: '', ingredients: ['water'], instructions: ['boil'], aiEnhancedNotes: null
    }),
    updateAiEnhancedNotes: jest.fn()
  }
}))

import { recipeRoutes } from '../routes/recipes'
import { AiRateLimitError } from '../services/ai/errors'

const { recipeAiService } = require('../services/recipeAiService')
const { recipeEnhancementService } = require('../services/recipeEnhancementService')

const app = express()
app.use(express.json())
app.use('/api/recipes', recipeRoutes)
app.use((error: any, _req: any, res: any, _next: any) => {
  res.status(error.statusCode || error.status || 500).json({ error: { message: error.message } })
})

const errors: Array<[string, Error]> = [
  ['AiRateLimitError', new AiRateLimitError()],
  ['capitalised message fallback', new Error('Rate limit exceeded for AI service')],
]

describe.each(errors)('AI rate limit -> 429 (%s)', (_name, err) => {
  beforeEach(() => jest.clearAllMocks())

  it('parse-text-gemini', async () => {
    recipeAiService.parseRecipeText.mockRejectedValue(err)
    await request(app).post('/api/recipes/parse-text-gemini').send({ text: 'some recipe' }).expect(429)
  })

  it('parse-image', async () => {
    recipeAiService.parseRecipeFromImage.mockRejectedValue(err)
    await request(app)
      .post('/api/recipes/parse-image')
      .attach('image', Buffer.from('fakeimage'), { filename: 'a.jpg', contentType: 'image/jpeg' })
      .expect(429)
  })

  it('enhance', async () => {
    recipeEnhancementService.enhanceRecipe.mockRejectedValue(err)
    await request(app).post('/api/recipes/r1/enhance').expect(429)
  })
})
