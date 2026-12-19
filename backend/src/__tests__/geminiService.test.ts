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
import { GEMINI_MODEL, AiRateLimitError } from '../services/geminiClient'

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
    await expect(geminiService.parseRecipeText('x')).rejects.toThrow(AiRateLimitError)
    await expect(geminiService.parseRecipeFromImage(Buffer.from('i'))).rejects.toThrow(AiRateLimitError)
  })

  it('does not treat an unrelated "429" in the message as a rate limit', async () => {
    mockGenerateContent.mockRejectedValue(new Error('Parse failed at offset 14290429'))
    await expect(geminiService.parseRecipeText('x')).rejects.not.toThrow(AiRateLimitError)
  })

  it('maps API key errors', async () => {
    mockGenerateContent.mockRejectedValue(new Error('API key not valid'))
    await expect(geminiService.parseRecipeText('x')).rejects.toThrow('AI service configuration error')
  })
})

describe('recipeEnhancementService', () => {
  const enhancement = {
    keyTips: ['  *Sear:* 6 minutes  ', 5, ''],
    substitutions: [{ ingredient: 'milk', swap: 'oat milk', effect: 'less rich', extra: 1 }, { ingredient: 'x' }],
    variations: ['Thai: add curry paste'],
    troubleshooting: [{ problem: 'Splits', fix: 'Whisk off heat' }, 'bad'],
    makeAhead: 'Chop the day before.',
    storage: 'Fridge 3 days.',
    serving: ['Rice'],
    background: '',
    cookingTips: ['legacy key dropped'],
    bogus: 'x'
  }

  it('returns strictly sanitized v2 JSON', async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(enhancement) })
    const result = await recipeEnhancementService.enhanceRecipe(recipe)
    expect(result.v).toBe(2)
    expect(result.keyTips).toEqual(['*Sear:* 6 minutes'])
    expect(result.substitutions).toEqual([{ ingredient: 'milk', swap: 'oat milk', effect: 'less rich' }])
    expect(result.troubleshooting).toEqual([{ problem: 'Splits', fix: 'Whisk off heat' }])
    expect(Object.keys(result).sort()).toEqual(
      ['background', 'generatedAt', 'keyTips', 'makeAhead', 'serving', 'storage', 'substitutions', 'troubleshooting', 'v', 'variations'])
    expect(typeof result.generatedAt).toBe('string')
    expect(mockGenerateContent.mock.calls[0][0].model).toBe(GEMINI_MODEL)
  })

  it('extracts JSON surrounded by text and rejects non-JSON', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'Here:\n```json\n{"keyTips":["a"]}\n```' })
    expect((await recipeEnhancementService.enhanceRecipe(recipe)).keyTips).toEqual(['a'])
    mockGenerateContent.mockResolvedValue({ text: 'no json' })
    await expect(recipeEnhancementService.enhanceRecipe(recipe)).rejects.toThrow('Invalid JSON')
  })

  it('throws AiRateLimitError on quota/rate-limit failures', async () => {
    mockGenerateContent.mockRejectedValue(new Error('Quota exceeded: quota limit'))
    await expect(recipeEnhancementService.enhanceRecipe(recipe)).rejects.toBeInstanceOf(AiRateLimitError)
  })
})
