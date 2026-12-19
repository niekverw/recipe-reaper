import { getAiConfig, resetAiConfigForTests, DEFAULT_GEMINI_MODELS } from '../config/ai'

const KEYS = ['GEMINI_MODELS', 'GEMINI_MODEL', 'AI_FALLBACK_API_KEY', 'AI_FALLBACK_BASE_URL', 'AI_FALLBACK_MODEL',
  'AI_FALLBACK_VISION_MODEL', 'AI_REQUEST_BUDGET_MS', 'AI_ATTEMPT_TIMEOUT_MS']
beforeEach(() => { KEYS.forEach(k => delete process.env[k]); resetAiConfigForTests() })
afterAll(() => { KEYS.forEach(k => delete process.env[k]); resetAiConfigForTests() })

describe('getAiConfig', () => {
  it('has defaults', () => {
    const c = getAiConfig()
    expect(c.geminiModels).toEqual(DEFAULT_GEMINI_MODELS)
    expect(c.geminiModels[0]).toBe('gemini-3.5-flash-lite')
    expect(c.fallback).toMatchObject({
      apiKey: undefined, baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b', visionModel: 'qwen/qwen3.8-27b'
    })
    expect(c.requestBudgetMs).toBe(90000)
    expect(c.attemptTimeoutMs).toBe(60000)
  })

  it('parses GEMINI_MODELS and numeric overrides', () => {
    process.env.GEMINI_MODELS = ' a , b,,c '
    process.env.AI_REQUEST_BUDGET_MS = '1000'
    process.env.AI_ATTEMPT_TIMEOUT_MS = 'nope'
    process.env.AI_FALLBACK_BASE_URL = 'http://x/v1/'
    const c = getAiConfig()
    expect(c.geminiModels).toEqual(['a', 'b', 'c'])
    expect(c.requestBudgetMs).toBe(1000)
    expect(c.attemptTimeoutMs).toBe(60000)
    expect(c.fallback.baseUrl).toBe('http://x/v1')
  })

  it('puts legacy GEMINI_MODEL first (without duplicating)', () => {
    process.env.GEMINI_MODEL = 'gemini-2.5-flash'
    const m = getAiConfig().geminiModels
    expect(m[0]).toBe('gemini-2.5-flash')
    expect(m.filter(x => x === 'gemini-2.5-flash')).toHaveLength(1)
    expect(m).toHaveLength(DEFAULT_GEMINI_MODELS.length)
  })

  it('GEMINI_MODELS wins over legacy GEMINI_MODEL', () => {
    process.env.GEMINI_MODEL = 'old'
    process.env.GEMINI_MODELS = 'new'
    expect(getAiConfig().geminiModels).toEqual(['new'])
  })
})
