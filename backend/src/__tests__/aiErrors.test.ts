import { classifyAiError, AiRateLimitError, toServiceError, AiUnavailableError, AiConfigError } from '../services/ai/errors'
import { parseJsonResponse } from '../services/ai/json'

const withStatus = (status: any, msg = 'x') => Object.assign(new Error(msg), { status })

describe('classifyAiError', () => {
  it.each([
    [withStatus(429), 'rate_limit'],
    [new Error('You exceeded your current quota'), 'rate_limit'],
    [new Error('{"error":{"status":"RESOURCE_EXHAUSTED"}}'), 'rate_limit'],
    [new AiRateLimitError(), 'rate_limit'],
    [withStatus(503), 'overload'],
    [new Error('The model is overloaded. Please try again later.'), 'overload'],
    [new Error('high demand'), 'overload'],
    [Object.assign(new Error('x'), { name: 'AbortError' }), 'timeout'],
    [new Error('The operation was aborted'), 'timeout'],
    [withStatus(404), 'not_found'],
    [new Error('{"error":{"status":"NOT_FOUND"}}'), 'not_found'],
    [new Error('API key not valid'), 'auth'],
    [withStatus(401), 'auth'],
    [new Error('Parse failed at offset 14290429'), 'other'],
    [withStatus(400, 'bad prompt'), 'other']
  ])('%#', (err, kind) => expect(classifyAiError(err)).toBe(kind))
})

describe('toServiceError', () => {
  it('maps kinds', () => {
    expect(toServiceError('do', withStatus(429))).toBeInstanceOf(AiRateLimitError)
    expect(toServiceError('do', new Error('API key not valid'))).toBeInstanceOf(AiConfigError)
    expect(toServiceError('do', new AiConfigError()).message).toBe('AI service configuration error. Please contact support.')
    const u = new AiUnavailableError()
    expect(toServiceError('do', u)).toBe(u)
    expect(u.message).toBe('All AI models are busy right now. Please try again in a minute.')
    expect(toServiceError('do', new Error('boom')).message).toBe('Failed to do: boom')
    expect(toServiceError('do', 'str').message).toBe('Failed to do: Unknown error')
  })
})

describe('parseJsonResponse', () => {
  it('parses plain JSON', () => expect(parseJsonResponse('{"a":1}')).toEqual({ a: 1 }))
  it('extracts embedded JSON', () => expect(parseJsonResponse('here:\n{"a":1}\nthanks')).toEqual({ a: 1 }))
  it('throws without JSON', () => expect(() => parseJsonResponse('nope')).toThrow('Invalid JSON'))
})
