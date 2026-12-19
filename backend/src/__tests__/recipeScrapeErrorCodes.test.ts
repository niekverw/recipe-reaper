// @ts-nocheck
import request from 'supertest'
import express from 'express'
import { recipeRoutes } from '../routes/recipes'
import { errorHandler } from '../middleware/errorHandler'

jest.mock('../services/recipeAiService', () => ({ recipeAiService: { parseRecipeText: jest.fn() } }))
jest.mock('../services/recipeEnhancementService', () => ({ recipeEnhancementService: {} }))
jest.mock('../services/imageService', () => ({ imageService: {} }))
jest.mock('../services/scraperService', () => ({ scraperService: { scrapeRecipe: jest.fn() } }))

const { scraperService } = require('../services/scraperService')

const app = express()
app.use(express.json())
app.use('/api/recipes', recipeRoutes)
app.use(errorHandler)

const url = 'https://www.example.com/pasta'

describe('POST /api/recipes/scrape error codes', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  const cases: Array<[string, string, number, string]> = [
    ['403 Client Error: Forbidden for url: https://www.example.com/pasta', 'SOURCE_BLOCKED', 400, 'blocked'],
    ['429 Client Error: Too Many Requests for url: x', 'SOURCE_BLOCKED', 400, 'blocked'],
    ['Cloudflare challenge detected', 'SOURCE_BLOCKED', 400, 'blocked'],
    ['404 Client Error: Not Found for url: https://www.example.com/pasta', 'SOURCE_NOT_FOUND', 404, 'Recipe not found at the provided URL'],
    ['410 Client Error: Gone for url: https://www.example.com/403', 'SOURCE_NOT_FOUND', 404, 'Recipe not found at the provided URL'],
    ['HTTPSConnectionPool: Read timed out', 'SOURCE_UNREACHABLE', 500, 'Unable to reach the website'],
    ['ConnectionError: Max retries exceeded', 'SOURCE_UNREACHABLE', 500, 'Unable to reach the website'],
    ['No Recipe Schema found on page', 'SOURCE_NO_RECIPE', 404, 'No recipe data found'],
    ['recipe-scrapers exception: Website (x.com) not supported.', 'SOURCE_UNSUPPORTED', 400, 'not currently supported']
  ]

  it.each(cases)('%s -> %s', async (message, code, status, text) => {
    scraperService.scrapeRecipe.mockRejectedValue(new Error(message))
    const res = await request(app).post('/api/recipes/scrape').send({ url })
    expect(res.status).toBe(status)
    expect(res.body.error.code).toBe(code)
    expect(res.body.error.message).toContain(text)
  })

  it('empty scrape result carries SOURCE_NO_RECIPE', async () => {
    scraperService.scrapeRecipe.mockResolvedValue({ name: 'x', ingredients: [], instructions: [] })
    const res = await request(app).post('/api/recipes/scrape').send({ url })
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('SOURCE_NO_RECIPE')
  })

  it('unclassified errors have no code', async () => {
    scraperService.scrapeRecipe.mockRejectedValue(new Error('something odd'))
    const res = await request(app).post('/api/recipes/scrape').send({ url })
    expect(res.status).toBe(500)
    expect(res.body.error.code).toBeUndefined()
  })
})
