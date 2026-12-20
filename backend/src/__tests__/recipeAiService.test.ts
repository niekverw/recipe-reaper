const mockGenerate = jest.fn()
jest.mock('../services/ai/llm', () => ({ generate: (...a: any[]) => mockGenerate(...a) }))
jest.mock('sharp', () => {
  const chain: any = {}
  chain.rotate = jest.fn(() => chain)
  chain.resize = jest.fn(() => chain)
  chain.flatten = jest.fn(() => chain)
  chain.jpeg = jest.fn(() => chain)
  chain.toBuffer = jest.fn(async () => Buffer.from('jpegbytes'))
  return jest.fn(() => chain)
})

import { recipeAiService, MAX_PAGE_TEXT_CHARS } from '../services/recipeAiService'
import { recipeEnhancementService } from '../services/recipeEnhancementService'
import { AiRateLimitError, AiUnavailableError } from '../services/ai/errors'

const recipe = { name: 'Pancakes', description: 'd', ingredients: ['200g flour'], instructions: ['Mix'], servings: 4 }
const noPlaceholders = (s: string) => expect(s.match(/\{[a-z_]+\}/g)).toBeNull()

beforeEach(() => {
  mockGenerate.mockReset()
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('parseRecipeText', () => {
  it('parses JSON and sends a json request', async () => {
    mockGenerate.mockResolvedValue(JSON.stringify(recipe))
    const result = await recipeAiService.parseRecipeText('Pancakes: 200g flour')
    expect(result.name).toBe('Pancakes')
    const req = mockGenerate.mock.calls[0][0]
    expect(req.json).toBe(true)
    expect(req.image).toBeUndefined()
    expect(req.prompt).toContain('DO NOT TRANSLATE')
    expect(req.prompt).toContain('Pancakes: 200g flour')
  })

  it('extracts embedded JSON, fills default description, coerces arrays', async () => {
    mockGenerate.mockResolvedValue(`here:\n${JSON.stringify({ ...recipe, description: '', ingredients: 'x' })}\nthanks`)
    const result = await recipeAiService.parseRecipeText('x')
    expect(result.description).toBe('Recipe imported from text')
    expect(result.ingredients).toEqual([])
  })

  it('includes additional context and translation instruction in every slot', async () => {
    mockGenerate.mockResolvedValue(JSON.stringify(recipe))
    await recipeAiService.parseRecipeText('x', 'Dutch', 'less sugar')
    const { prompt } = mockGenerate.mock.calls[0][0]
    expect(prompt).toContain('less sugar')
    expect(prompt.split(', translate to Dutch').length - 1).toBe(4)
    noPlaceholders(prompt)
  })

  it('rejects incomplete recipes', async () => {
    mockGenerate.mockResolvedValue('{"name":"x"}')
    await expect(recipeAiService.parseRecipeText('x')).rejects.toThrow('Missing required recipe fields')
  })

  it('maps errors', async () => {
    mockGenerate.mockRejectedValue(new AiRateLimitError())
    await expect(recipeAiService.parseRecipeText('x')).rejects.toBeInstanceOf(AiRateLimitError)
    mockGenerate.mockRejectedValue(new AiUnavailableError())
    await expect(recipeAiService.parseRecipeText('x')).rejects.toBeInstanceOf(AiUnavailableError)
    mockGenerate.mockRejectedValue(new Error('API key not valid'))
    await expect(recipeAiService.parseRecipeText('x')).rejects.toThrow('AI service configuration error')
    mockGenerate.mockRejectedValue(new Error('boom'))
    await expect(recipeAiService.parseRecipeText('x')).rejects.toThrow('Failed to parse recipe text: boom')
  })
})

describe('parseRecipeFromImage', () => {
  it('sends the downsampled image and a placeholder-free prompt', async () => {
    mockGenerate.mockResolvedValue(JSON.stringify(recipe))
    const result = await recipeAiService.parseRecipeFromImage(Buffer.from('img'), 'French')
    expect(result.name).toBe('Pancakes')
    const req = mockGenerate.mock.calls[0][0]
    expect(req.image).toEqual({ data: Buffer.from('jpegbytes').toString('base64'), mimeType: 'image/jpeg' })
    expect(req.prompt).toContain(', translate to French')
    noPlaceholders(req.prompt)
  })

  it('uses the image default description', async () => {
    mockGenerate.mockResolvedValue(JSON.stringify({ ...recipe, description: '' }))
    expect((await recipeAiService.parseRecipeFromImage(Buffer.from('img'))).description).toBe('Recipe imported from image')
  })

  it('requires a buffer', async () => {
    await expect(recipeAiService.parseRecipeFromImage(Buffer.alloc(0))).rejects.toThrow('Image buffer is required')
  })
})

describe('formatPageText', () => {
  it('formats in a single call with name and language', async () => {
    mockGenerate.mockResolvedValue('*Notes*\nKeep this.')
    const out = await recipeAiService.formatPageText('Notes\nKeep this.', 'Bolognese', 'Dutch')
    expect(out).toBe('*Notes*\nKeep this.')
    expect(mockGenerate).toHaveBeenCalledTimes(1)
    const { prompt } = mockGenerate.mock.calls[0][0]
    expect(prompt).toContain('Bolognese')
    expect(prompt).toContain('Translate everything to Dutch')
    expect(prompt).toContain('The text has no section headers')
    expect(prompt).toContain('Notes\nKeep this.')
    noPlaceholders(prompt)
  })

  it('keeps headers when the source has them', async () => {
    mockGenerate.mockResolvedValue('x')
    await recipeAiService.formatPageText('*Tips*\nfoo', 'R')
    expect(mockGenerate.mock.calls[0][0].prompt).toContain('Keep the section headers exactly as written')
  })

  it('truncates oversized text', async () => {
    mockGenerate.mockResolvedValue('x')
    await recipeAiService.formatPageText('w'.repeat(MAX_PAGE_TEXT_CHARS + 5000), 'R')
    const { prompt } = mockGenerate.mock.calls[0][0]
    expect(prompt.length).toBeLessThan(MAX_PAGE_TEXT_CHARS + 2000)
  })

  it('propagates rate limits', async () => {
    mockGenerate.mockRejectedValue(new AiRateLimitError())
    await expect(recipeAiService.formatPageText('text', 'R')).rejects.toBeInstanceOf(AiRateLimitError)
  })
})

describe('recipeEnhancementService', () => {
  const enhancement = {
    cookingTips: ['t'], traditionalNotes: 'n', modernVariations: 'bad', troubleshooting: [],
    servingSuggestions: [], storageNotes: 's'
  }

  it('returns sanitized enhancement JSON with a placeholder-free prompt', async () => {
    mockGenerate.mockResolvedValue(JSON.stringify(enhancement))
    const result = await recipeEnhancementService.enhanceRecipe({ ...recipe, language: 'nl' })
    expect(result.cookingTips).toEqual(['t'])
    expect(result.modernVariations).toEqual([])
    const req = mockGenerate.mock.calls[0][0]
    expect(req.json).toBe(true)
    noPlaceholders(req.prompt)
    await recipeEnhancementService.enhanceRecipe(recipe)
    noPlaceholders(mockGenerate.mock.calls[1][0].prompt)
  })

  it('maps rate limits', async () => {
    mockGenerate.mockRejectedValue(new Error('Quota exceeded: quota limit'))
    await expect(recipeEnhancementService.enhanceRecipe(recipe)).rejects.toBeInstanceOf(AiRateLimitError)
  })
})
