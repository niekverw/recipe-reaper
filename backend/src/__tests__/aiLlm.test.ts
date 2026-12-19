const geminiGenerate = jest.fn()
const fallbackGenerate = jest.fn()
const createGemini = jest.fn()
const createFallback = jest.fn()

jest.mock('../services/ai/providers/geminiProvider', () => ({
  createGeminiProvider: (...a: any[]) => { createGemini(...a); return { name: 'gemini', generate: geminiGenerate } }
}))
jest.mock('../services/ai/providers/openAiCompatibleProvider', () => ({
  createOpenAiCompatibleProvider: (...a: any[]) => { createFallback(...a); return { name: 'fallback', generate: fallbackGenerate } }
}))

import { generate, resetLlmForTests, RATE_LIMIT_COOLDOWN_MS } from '../services/ai/llm'
import { resetAiConfigForTests } from '../config/ai'
import { AiRateLimitError, AiUnavailableError, AiConfigError } from '../services/ai/errors'

const status = (s: number | string, msg = 'err') => Object.assign(new Error(msg), { status: s })
const ENV = ['GEMINI_API_KEY', 'GEMINI_MODELS', 'GEMINI_MODEL', 'AI_FALLBACK_API_KEY', 'AI_FALLBACK_MODEL',
  'AI_FALLBACK_VISION_MODEL', 'AI_REQUEST_BUDGET_MS', 'AI_ATTEMPT_TIMEOUT_MS']
const models = (mock: jest.Mock) => mock.mock.calls.map(c => c[0].model)

beforeEach(() => {
  ENV.forEach(k => delete process.env[k])
  process.env.GEMINI_API_KEY = 'k'
  process.env.GEMINI_MODELS = 'g1,g2,g3'
  geminiGenerate.mockReset(); fallbackGenerate.mockReset(); createGemini.mockClear(); createFallback.mockClear()
  resetAiConfigForTests(); resetLlmForTests()
})
afterEach(() => jest.useRealTimers())
afterAll(() => { ENV.forEach(k => delete process.env[k]); resetAiConfigForTests() })

const withFallback = () => {
  process.env.AI_FALLBACK_API_KEY = 'fk'
  process.env.AI_FALLBACK_MODEL = 'text-fb'
  process.env.AI_FALLBACK_VISION_MODEL = 'vision-fb'
  resetAiConfigForTests(); resetLlmForTests()
}

describe('generate model chain', () => {
  it('uses the first model and strips code fences', async () => {
    geminiGenerate.mockResolvedValue('```json\n{"a":1}\n```')
    expect(await generate({ prompt: 'p', label: 't' })).toBe('{"a":1}')
    expect(models(geminiGenerate)).toEqual(['g1'])
  })

  it.each([
    ['429', status(429)],
    ['503', status(503)],
    ['404', status(404)],
    ['abort', Object.assign(new Error('x'), { name: 'AbortError' })]
  ])('moves to the next model on %s, in order', async (_n, err) => {
    geminiGenerate.mockRejectedValueOnce(err).mockRejectedValueOnce(err).mockResolvedValueOnce('ok')
    expect(await generate({ prompt: 'p', label: 't' })).toBe('ok')
    expect(models(geminiGenerate)).toEqual(['g1', 'g2', 'g3'])
  })

  it('moves on after an empty response', async () => {
    geminiGenerate.mockResolvedValueOnce('  ').mockResolvedValueOnce('ok')
    expect(await generate({ prompt: 'p', label: 't' })).toBe('ok')
  })

  it('moves on after a model-specific error and succeeds with the next model', async () => {
    geminiGenerate.mockRejectedValueOnce(status(400, 'feature not supported')).mockResolvedValue('ok')
    await expect(generate({ prompt: 'p', label: 't' })).resolves.toBe('ok')
    expect(geminiGenerate).toHaveBeenCalledTimes(2)
  })

  it('rethrows the real error when every model rejects the request', async () => {
    const err = status(400, 'bad prompt')
    geminiGenerate.mockRejectedValue(err)
    withFallback()
    fallbackGenerate.mockRejectedValue(err)
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBe(err)
  })

  it('does not use the fallback unless its key is set', async () => {
    geminiGenerate.mockRejectedValue(status(503))
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBeInstanceOf(AiUnavailableError)
    expect(createFallback).not.toHaveBeenCalled()
  })

  it('uses the text fallback model after all Gemini models fail', async () => {
    withFallback()
    geminiGenerate.mockRejectedValue(status(429))
    fallbackGenerate.mockResolvedValue('from fb')
    expect(await generate({ prompt: 'p', json: true, label: 't' })).toBe('from fb')
    expect(models(geminiGenerate)).toEqual(['g1', 'g2', 'g3'])
    expect(models(fallbackGenerate)).toEqual(['text-fb'])
    expect(fallbackGenerate.mock.calls[0][0].json).toBe(true)
  })

  it('uses the vision fallback model for image requests', async () => {
    withFallback()
    geminiGenerate.mockRejectedValue(status(503))
    fallbackGenerate.mockResolvedValue('ok')
    const image = { data: 'abc', mimeType: 'image/jpeg' }
    await generate({ prompt: 'p', image, label: 't' })
    expect(models(fallbackGenerate)).toEqual(['vision-fb'])
    expect(fallbackGenerate.mock.calls[0][0].image).toEqual(image)
  })

  it('skips Gemini models after an auth failure and goes to the fallback', async () => {
    withFallback()
    geminiGenerate.mockRejectedValue(new Error('API key not valid'))
    fallbackGenerate.mockResolvedValue('ok')
    expect(await generate({ prompt: 'p', label: 't' })).toBe('ok')
    expect(geminiGenerate).toHaveBeenCalledTimes(1)
  })

  it('throws AiConfigError when only auth failures happen, or nothing is configured', async () => {
    geminiGenerate.mockRejectedValue(new Error('API key not valid'))
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBeInstanceOf(AiConfigError)
    delete process.env.GEMINI_API_KEY
    resetAiConfigForTests(); resetLlmForTests()
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBeInstanceOf(AiConfigError)
  })
})

describe('generate failure mapping', () => {
  it('all rate limited -> AiRateLimitError', async () => {
    geminiGenerate.mockRejectedValue(status(429))
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBeInstanceOf(AiRateLimitError)
  })
  it('mixed -> AiUnavailableError', async () => {
    geminiGenerate.mockRejectedValueOnce(status(429)).mockRejectedValueOnce(status(503)).mockRejectedValueOnce(status(429))
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBeInstanceOf(AiUnavailableError)
  })
})

describe('timeouts and budget', () => {
  it('aborts a hanging attempt after the attempt timeout and tries the next', async () => {
    process.env.AI_ATTEMPT_TIMEOUT_MS = '20'
    resetAiConfigForTests(); resetLlmForTests()
    let signal: AbortSignal | undefined
    geminiGenerate.mockImplementationOnce(({ signal: s }) => { signal = s; return new Promise(() => {}) })
    geminiGenerate.mockResolvedValueOnce('ok')
    expect(await generate({ prompt: 'p', label: 't' })).toBe('ok')
    expect(signal?.aborted).toBe(true)
  })

  it('stops when the total budget is exhausted', async () => {
    process.env.AI_ATTEMPT_TIMEOUT_MS = '30'
    process.env.AI_REQUEST_BUDGET_MS = '50'
    resetAiConfigForTests(); resetLlmForTests()
    geminiGenerate.mockImplementation(() => new Promise(() => {}))
    const t0 = Date.now()
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBeInstanceOf(AiUnavailableError)
    expect(Date.now() - t0).toBeLessThan(500)
    expect(geminiGenerate.mock.calls.length).toBeLessThan(3)
  })
})

describe('rate-limit cooldown', () => {
  it('skips a rate-limited model on later calls until the cooldown passes', async () => {
    jest.useFakeTimers({ now: 1_000_000 })
    geminiGenerate.mockRejectedValueOnce(status(429)).mockResolvedValue('ok')
    await generate({ prompt: 'p', label: 't' })          // g1 429 -> g2
    geminiGenerate.mockClear()
    await generate({ prompt: 'p', label: 't' })
    expect(models(geminiGenerate)).toEqual(['g2'])         // g1 skipped
    jest.setSystemTime(1_000_000 + RATE_LIMIT_COOLDOWN_MS + 1)
    geminiGenerate.mockClear()
    await generate({ prompt: 'p', label: 't' })
    expect(models(geminiGenerate)).toEqual(['g1'])
  })

  it('still tries cooled-down models last when others fail', async () => {
    geminiGenerate.mockRejectedValue(status(429))
    await expect(generate({ prompt: 'p', label: 't' })).rejects.toBeInstanceOf(AiRateLimitError)
    geminiGenerate.mockClear()
    geminiGenerate.mockRejectedValueOnce(status(503)).mockRejectedValueOnce(status(503)).mockResolvedValueOnce('ok')
    // all are cooled down -> order preserved, all attempted
    expect(await generate({ prompt: 'p', label: 't' })).toBe('ok')
    expect(models(geminiGenerate)).toEqual(['g1', 'g2', 'g3'])
  })
})
