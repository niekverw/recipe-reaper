const mockGenerateContent = jest.fn()

jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: { generateContent: mockGenerateContent }
  }))
}))

jest.mock('sharp', () => {
  const chain: any = {}
  chain.resize = jest.fn(() => chain)
  chain.jpeg = jest.fn(() => chain)
  chain.toBuffer = jest.fn(async () => Buffer.from('jpegbytes'))
  return jest.fn(() => chain)
})

process.env.GEMINI_API_KEY = 'test-key'

import { geminiService } from '../services/geminiService'
import { recipeEnhancementService } from '../services/recipeEnhancementService'
import { GEMINI_MODEL } from '../services/geminiClient'

const recipe = { name: 'Pancakes', description: 'd', ingredients: ['200g flour'], instructions: ['Mix'], servings: 4 }

beforeEach(() => {
  mockGenerateContent.mockReset()
  jest.spyOn(console, 'log').mockImplementation(() => {})
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('geminiService', () => {
  it('parses text into recipe JSON using the configured model', async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(recipe) })
    const result = await geminiService.parseRecipeText('Pancakes: 200g flour')
    expect(result.name).toBe('Pancakes')
    expect(result.name).toBe('Pancakes')
    const call = mockGenerateContent.mock.calls[0][0]
    expect(call.model).toBe(GEMINI_MODEL)
    expect(call.contents).toContain('Pancakes: 200g flour')
  })

  it('extracts JSON embedded in surrounding text', async () => {
    mockGenerateContent.mockResolvedValue({ text: `here:\n${JSON.stringify(recipe)}\nthanks` })
    const result = await geminiService.parseRecipeText('x')
    expect(result.name).toBe('Pancakes')
  })

  it('passes the image as inlineData', async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(recipe) })
    const result = await geminiService.parseRecipeFromImage(Buffer.from('img'))
    expect(result.name).toBe('Pancakes')
    const { contents } = mockGenerateContent.mock.calls[0][0]
    expect(contents[1]).toEqual({
      inlineData: { data: Buffer.from('jpegbytes').toString('base64'), mimeType: 'image/jpeg' }
    })
  })

  it.each([
    ['ApiError status 429', Object.assign(new Error('{"error":{"message":"Too many"}}'), { status: 429 })],
    ['quota text', new Error('You exceeded your current quota')],
    ['RESOURCE_EXHAUSTED', new Error('{"error":{"status":"RESOURCE_EXHAUSTED"}}')]
  ])('maps %s to the rate-limit message', async (_n, err) => {
    mockGenerateContent.mockRejectedValue(err)
    await expect(geminiService.parseRecipeText('x')).rejects.toThrow('Rate limit exceeded for AI service')
    await expect(geminiService.parseRecipeFromImage(Buffer.from('i'))).rejects.toThrow('Rate limit exceeded for AI service')
  })

  it('maps API key errors', async () => {
    mockGenerateContent.mockRejectedValue(new Error('API key not valid'))
    await expect(geminiService.parseRecipeText('x')).rejects.toThrow('AI service configuration error')
  })
})

describe('recipeEnhancementService', () => {
  const enhancement = {
    cookingTips: ['t'], traditionalNotes: 'n', modernVariations: [], troubleshooting: [],
    servingSuggestions: [], storageNotes: 's'
  }

  it('returns sanitized enhancement JSON', async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(enhancement) })
    const result = await recipeEnhancementService.enhanceRecipe(recipe)
    expect(result.cookingTips).toEqual(['t'])
    expect(mockGenerateContent.mock.calls[0][0].model).toBe(GEMINI_MODEL)
  })

  it('keeps quota/rate-limit text in the error so the controller can match it', async () => {
    mockGenerateContent.mockRejectedValue(new Error('Quota exceeded: quota limit'))
    await expect(recipeEnhancementService.enhanceRecipe(recipe)).rejects.toThrow(/Failed to enhance recipe: .*quota/)
  })
})
