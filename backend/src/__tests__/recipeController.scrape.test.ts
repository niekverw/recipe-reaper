// @ts-nocheck
import request from 'supertest'
import express from 'express'
import { recipeRoutes } from '../routes/recipes'
import { PostgreSQLDatabase } from '../models/database-pg'

// Mock services to avoid requiring API keys
jest.mock('../services/recipeAiService', () => ({
  recipeAiService: {
    parseRecipeText: jest.fn(),
    formatPageText: jest.fn()
  }
}))

jest.mock('../services/recipeEnhancementService', () => ({
  recipeEnhancementService: {}
}))

jest.mock('../services/imageService', () => ({
  imageService: {}
}))

// Mock the scraperService
jest.mock('../services/scraperService', () => ({
  scraperService: {
    scrapeRecipe: jest.fn()
  }
}))

const { scraperService } = require('../services/scraperService')
const { recipeAiService } = require('../services/recipeAiService')

const parseRecipeTextMock = recipeAiService.parseRecipeText as jest.Mock
const formatPageTextMock = recipeAiService.formatPageText as jest.Mock

// Create test app
const app = express()
app.use(express.json())
app.use('/api/recipes', recipeRoutes)

// Error handler middleware
app.use((error: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  const statusCode = error.statusCode || error.status || 500
  res.status(statusCode).json({
    error: {
      message: error.message || 'Internal server error'
    }
  })
})

describe('Recipe Scraper API', () => {
  beforeAll(async () => {
    // Database is already initialized by setup.ts
  })

  afterAll(async () => {
    // Database will be closed by setup.ts
  })

  beforeEach(() => {
    jest.clearAllMocks()
    parseRecipeTextMock.mockReset()
    parseRecipeTextMock.mockResolvedValue({})
    formatPageTextMock.mockReset()
    formatPageTextMock.mockResolvedValue('')
  })

  describe('POST /api/recipes/scrape', () => {
    const validUrl = 'https://cooking.nytimes.com/recipes/1022068-skillet-chicken-with-mushrooms-and-caramelized-onions'
    const mockScrapedData = {
      name: 'Test Recipe',
      description: 'A delicious test recipe',
      ingredients: ['2 cups flour', '1 tsp salt'],
      instructions: 'Mix ingredients\nBake for 30 minutes',
      image: 'https://example.com/image.jpg',
      prepTimeMinutes: 15,
      totalTimeMinutes: 45,
      yields: '4 servings'
    }

    it('should successfully scrape and return recipe data', async () => {
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue(mockScrapedData)
      parseRecipeTextMock.mockResolvedValue({
        name: 'AI Recipe',
        description: 'AI enhanced description',
        ingredients: ['AI flour', 'AI salt'],
        instructions: ['AI step 1', 'AI step 2'],
        prepTimeMinutes: 20,
        totalTimeMinutes: 50,
        servings: 5
      })

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(200)

      expect(response.body).toHaveProperty('recipeData')
      expect(response.body.recipeData).toMatchObject({
        name: 'AI',
        description: 'AI enhanced description',
        ingredients: ['AI flour', 'AI salt'],
        instructions: ['AI step 1', 'AI step 2'],
        sourceUrl: validUrl,
        prepTimeMinutes: 20,
        totalTimeMinutes: 50,
        servings: 5
      })

      expect(scraperService.scrapeRecipe).toHaveBeenCalledWith(validUrl)
      expect(parseRecipeTextMock).toHaveBeenCalledTimes(1)
    })

    const longFormatted = '*Why This Works*\n- ' + 'Author text kept verbatim. '.repeat(10)

    it('should format pageText separately, keep it out of the parser input and use it as description', async () => {
      ;(scraperService.scrapeRecipe as jest.Mock).mockResolvedValue({ ...mockScrapedData, pageText: 'Gelatin note XYZ' })
      parseRecipeTextMock.mockResolvedValue({ name: 'AI', description: 'Parser description', ingredients: ['a'], instructions: ['b'] })
      formatPageTextMock.mockResolvedValue(longFormatted)

      const response = await request(app).post('/api/recipes/scrape').send({ url: validUrl, targetLanguage: 'Dutch' }).expect(200)

      expect(parseRecipeTextMock.mock.calls[0][0]).not.toContain('Gelatin note XYZ')
      expect(formatPageTextMock).toHaveBeenCalledWith('A delicious test recipe\n\nGelatin note XYZ', 'Test Recipe', 'Dutch')
      expect(parseRecipeTextMock.mock.calls[0][1]).toBe('Dutch')
      expect(response.body.recipeData.description).toContain('Author text kept verbatim.')
      expect(response.body.recipeData.description).not.toContain('Parser description')
      expect(response.body.recipeData.originalScrapedData).toContain('Gelatin note XYZ')
    })

    it('should fall back to the parser description when formatPageText rejects', async () => {
      ;(scraperService.scrapeRecipe as jest.Mock).mockResolvedValue({ ...mockScrapedData, pageText: 'Gelatin note XYZ' })
      parseRecipeTextMock.mockResolvedValue({ name: 'AI', description: 'Parser description', ingredients: ['a'], instructions: ['b'] })
      formatPageTextMock.mockRejectedValue(new Error('boom'))

      const response = await request(app).post('/api/recipes/scrape').send({ url: validUrl }).expect(200)

      expect(response.body.recipeData.description).toBe('Parser description')
    })

    it('should fall back to the parser description when formatted text is empty or too short', async () => {
      ;(scraperService.scrapeRecipe as jest.Mock).mockResolvedValue({ ...mockScrapedData, pageText: 'Gelatin note XYZ' })
      parseRecipeTextMock.mockResolvedValue({ name: 'AI', description: 'Parser description', ingredients: ['a'], instructions: ['b'] })

      for (const value of ['', '   ', 'too short']) {
        formatPageTextMock.mockResolvedValue(value)
        const response = await request(app).post('/api/recipes/scrape').send({ url: validUrl }).expect(200)
        expect(response.body.recipeData.description).toBe('Parser description')
      }
    })

    it('should still use formatted text when the parser fails', async () => {
      ;(scraperService.scrapeRecipe as jest.Mock).mockResolvedValue({ ...mockScrapedData, pageText: 'Gelatin note XYZ' })
      parseRecipeTextMock.mockRejectedValue(new Error('parser down'))
      formatPageTextMock.mockResolvedValue(longFormatted)

      const response = await request(app).post('/api/recipes/scrape').send({ url: validUrl }).expect(200)

      expect(response.body.recipeData.description).toContain('Author text kept verbatim.')
    })

    it('should not call formatPageText when includePageText is false', async () => {
      ;(scraperService.scrapeRecipe as jest.Mock).mockResolvedValue({ ...mockScrapedData, pageText: 'Gelatin note XYZ' })

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl, includePageText: false })
        .expect(200)

      expect(formatPageTextMock).not.toHaveBeenCalled()
      expect(parseRecipeTextMock.mock.calls[0][0]).not.toContain('Gelatin note XYZ')
      expect(response.body.recipeData.originalScrapedData).toContain('Gelatin note XYZ')
    })

    it('should not call formatPageText when there is no pageText', async () => {
      ;(scraperService.scrapeRecipe as jest.Mock).mockResolvedValue(mockScrapedData)

      await request(app).post('/api/recipes/scrape').send({ url: validUrl }).expect(200)

      expect(formatPageTextMock).not.toHaveBeenCalled()
    })

    it('should handle missing optional fields gracefully', async () => {
      const minimalData = {
        name: 'Minimal Recipe',
        ingredients: ['1 ingredient'],
        instructions: '1 instruction'
      }
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue(minimalData)
      parseRecipeTextMock.mockResolvedValue({})

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(200)

      expect(response.body.recipeData).toMatchObject({
        name: 'Minimal',
        description: 'Recipe imported from web',
        ingredients: ['1 ingredient'],
        instructions: ['1 instruction'],
        sourceUrl: validUrl,
        originalScrapedData: JSON.stringify(minimalData)
      })
    })

    it('should parse various duration formats', async () => {
      const testCases = [
        { prepTimeMinutes: 30, expected: 30, field: 'prepTimeMinutes' },
        { prepTimeMinutes: 90, expected: 90, field: 'prepTimeMinutes' },
        { totalTimeMinutes: 120, expected: 120, field: 'totalTimeMinutes' }
      ]

      for (const testCase of testCases) {
        ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue({
          ...mockScrapedData,
          ...testCase
        })
        parseRecipeTextMock.mockResolvedValue({
          ingredients: ['AI flour'],
          instructions: ['AI step']
        })

        const response = await request(app)
          .post('/api/recipes/scrape')
          .send({ url: validUrl })
          .expect(200)

        expect(response.body.recipeData[testCase.field]).toBe(testCase.expected)
      }
    })

    it('should parse various serving formats', async () => {
      const testCases = [
        { yields: '4 servings', expected: 4 },
        { yields: 'Makes 6', expected: 6 },
        { yields: '8', expected: 8 }
      ]

      for (const testCase of testCases) {
        ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue({
          ...mockScrapedData,
          yields: testCase.yields
        })
        parseRecipeTextMock.mockResolvedValue({
          servings: testCase.expected,
          ingredients: ['AI flour'],
          instructions: ['AI step']
        })

        const response = await request(app)
          .post('/api/recipes/scrape')
          .send({ url: validUrl })
          .expect(200)

        expect(response.body.recipeData.servings).toBe(testCase.expected)
      }
    })

    it('should parse image URLs from various formats', async () => {
      const testCases = [
        { image: 'https://example.com/image.jpg', expected: 'https://example.com/image.jpg' },
        // No image from scraper -> controller omits the image field
        { image: null, expected: undefined },
        { image: undefined, expected: undefined }
      ]

      for (const testCase of testCases) {
        ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue({
          ...mockScrapedData,
          image: testCase.image
        })
        parseRecipeTextMock.mockResolvedValue({
          ingredients: ['AI flour'],
          instructions: ['AI step']
        })

        const response = await request(app)
          .post('/api/recipes/scrape')
          .send({ url: validUrl })
          .expect(200)

        expect(response.body.recipeData.image).toBe(testCase.expected)
      }
    })

    it('should return 400 for missing URL', async () => {
      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({})
        .expect(400)

      expect(response.body.error.message).toBe('URL is required')
    })

    it('should return 400 for empty URL', async () => {
      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: '' })
        .expect(400)

      expect(response.body.error.message).toBe('URL is required')
    })

    it('should return 400 for invalid URL format', async () => {
      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: 'not-a-url' })
        .expect(400)

      expect(response.body.error.message).toBe('Invalid URL format')
    })

    it('should handle scraper returning null/empty data', async () => {
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue(null)
      parseRecipeTextMock.mockResolvedValue({})

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(404)

      expect(response.body.error.message).toBe('No recipe data found at the provided URL')
    })

    it('should handle 404 errors from scraper', async () => {
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockRejectedValue(new Error('404 not found'))
      parseRecipeTextMock.mockResolvedValue({})

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(404)

      expect(response.body.error.message).toBe('Recipe not found at the provided URL')
    })

    it('should handle network timeout errors', async () => {
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockRejectedValue(new Error('network timeout'))
      parseRecipeTextMock.mockResolvedValue({})

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(500)

      expect(response.body.error.message).toBe('Unable to reach the website. Please check the URL and try again.')
    })

    it('should handle general scraper errors', async () => {
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockRejectedValue(new Error('Scraper failed'))
      parseRecipeTextMock.mockResolvedValue({})

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(500)

      expect(response.body.error.message).toBeDefined()
    })

    it('should return 404 when scraper returns no ingredients or instructions', async () => {
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue({})

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(404)

      expect(response.body.error.message).toContain('No recipe data found')
      expect(parseRecipeTextMock).not.toHaveBeenCalled()
    })

    it('should fall back to scraped data when Gemini parsing fails', async () => {
      ;(scraperService.scrapeRecipe as jest.MockedFunction<typeof scraperService.scrapeRecipe>).mockResolvedValue(mockScrapedData)
      parseRecipeTextMock.mockRejectedValue(new Error('API unavailable'))

      const response = await request(app)
        .post('/api/recipes/scrape')
        .send({ url: validUrl })
        .expect(200)

      expect(response.body.recipeData).toMatchObject({
        name: 'Test',
        ingredients: ['2 cups flour', '1 tsp salt'],
        instructions: ['Mix ingredients', 'Bake for 30 minutes']
      })
    })
  })
})