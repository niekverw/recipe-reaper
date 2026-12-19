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

import { geminiService, splitPageTextIntoChunks } from '../services/geminiService'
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
    cookingTips: ['t'], traditionalNotes: 'n', modernVariations: [], troubleshooting: [],
    servingSuggestions: [], storageNotes: 's'
  }

  it('returns sanitized enhancement JSON', async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(enhancement) })
    const result = await recipeEnhancementService.enhanceRecipe(recipe)
    expect(result.cookingTips).toEqual(['t'])
    expect(mockGenerateContent.mock.calls[0][0].model).toBe(GEMINI_MODEL)
  })

  it('throws AiRateLimitError on quota/rate-limit failures', async () => {
    mockGenerateContent.mockRejectedValue(new Error('Quota exceeded: quota limit'))
    await expect(recipeEnhancementService.enhanceRecipe(recipe)).rejects.toBeInstanceOf(AiRateLimitError)
  })
})

describe('splitPageTextIntoChunks', () => {
  it('returns a single chunk for short text', () => {
    expect(splitPageTextIntoChunks('hello\n\nworld')).toEqual(['hello\n\nworld'])
  })

  it('splits at *Header* boundaries, within the limit, preserving order and content', () => {
    const section = (h: string) => `*${h}*\n\n${'word '.repeat(150).trim()}`
    const text = ['A', 'B', 'C', 'D', 'E'].map(section).join('\n\n')
    const chunks = splitPageTextIntoChunks(text, 1000)
    expect(chunks.length).toBeGreaterThan(1)
    chunks.forEach(c => expect(c.length).toBeLessThanOrEqual(1000))
    chunks.forEach(c => expect(c.startsWith('*')).toBe(true))
    expect(chunks.join('\n\n')).toBe(text)
  })

  it('falls back to blank lines when there are no headers', () => {
    const paras = Array.from({ length: 10 }, (_, i) => `P${i} ` + 'x'.repeat(200))
    const chunks = splitPageTextIntoChunks(paras.join('\n\n'), 700)
    expect(chunks.length).toBeGreaterThan(1)
    chunks.forEach(c => expect(c.length).toBeLessThanOrEqual(700))
    expect(chunks.join('\n\n')).toBe(paras.join('\n\n'))
  })

  it('hard-cuts a single oversized paragraph', () => {
    const chunks = splitPageTextIntoChunks('y'.repeat(2500), 1000)
    expect(chunks).toHaveLength(3)
    chunks.forEach(c => expect(c.length).toBeLessThanOrEqual(1000))
  })
})

describe('geminiService.formatPageText', () => {
  it('formats short text in one call, strips code fences, includes name and language', async () => {
    mockGenerateContent.mockResolvedValue({ text: '```\n*Notes*\nKeep this.\n```' })
    const out = await geminiService.formatPageText('Notes\nKeep this.', 'Bolognese', 'Dutch')
    expect(out).toBe('*Notes*\nKeep this.')
    expect(mockGenerateContent).toHaveBeenCalledTimes(1)
    const prompt = mockGenerateContent.mock.calls[0][0].contents
    expect(prompt).toContain('Bolognese')
    expect(prompt).toContain('Dutch')
    expect(prompt).toContain('Notes\nKeep this.')
  })

  it('runs long text as parallel chunk calls and joins results in order', async () => {
    const text = ['A', 'B', 'C'].map(h => `*${h}*\n\n${'z'.repeat(4000)}`).join('\n\n')
    mockGenerateContent.mockImplementation(async ({ contents }: any) => {
      const h = contents.match(/\*([ABC])\*/)[1]
      // later chunks resolve first to prove ordering is by input order
      await new Promise(r => setTimeout(r, h === 'A' ? 30 : 1))
      return { text: `out-${h}` }
    })
    const out = await geminiService.formatPageText(text, 'R')
    expect(mockGenerateContent).toHaveBeenCalledTimes(3)
    expect(out).toBe('out-A\n\nout-B\n\nout-C')
  })

  it('throws AiRateLimitError on rate limit and errors on empty responses', async () => {
    mockGenerateContent.mockRejectedValue(new Error('429 RESOURCE_EXHAUSTED'))
    await expect(geminiService.formatPageText('text', 'R')).rejects.toBeInstanceOf(AiRateLimitError)
    mockGenerateContent.mockReset()
    mockGenerateContent.mockResolvedValue({ text: '' })
    await expect(geminiService.formatPageText('text', 'R')).rejects.toThrow()
  })
})
