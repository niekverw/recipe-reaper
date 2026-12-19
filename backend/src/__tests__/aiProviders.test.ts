const mockGenerateContent = jest.fn()
jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({ models: { generateContent: mockGenerateContent } }))
}))

import { createGeminiProvider } from '../services/ai/providers/geminiProvider'
import { createOpenAiCompatibleProvider } from '../services/ai/providers/openAiCompatibleProvider'

const signal = new AbortController().signal

describe('geminiProvider', () => {
  beforeEach(() => mockGenerateContent.mockReset().mockResolvedValue({ text: 'out' }))

  it('passes prompt, abort signal and JSON mime type for gemini-* models', async () => {
    expect(await createGeminiProvider('k').generate({ model: 'gemini-x', prompt: 'p', json: true, signal })).toBe('out')
    expect(mockGenerateContent).toHaveBeenCalledWith({
      model: 'gemini-x', contents: 'p', config: { abortSignal: signal, responseMimeType: 'application/json' }
    })
  })

  it('does not set responseMimeType for gemma models', async () => {
    await createGeminiProvider('k').generate({ model: 'gemma-4-31b-it', prompt: 'p', json: true, signal })
    expect(mockGenerateContent.mock.calls[0][0].config).toEqual({ abortSignal: signal })
  })

  it('sends images as inlineData', async () => {
    await createGeminiProvider('k').generate({
      model: 'gemini-x', prompt: 'p', image: { data: Buffer.from('img'), mimeType: 'image/jpeg' }, signal
    })
    expect(mockGenerateContent.mock.calls[0][0].contents).toEqual([
      'p', { inlineData: { data: Buffer.from('img').toString('base64'), mimeType: 'image/jpeg' } }
    ])
  })
})

describe('openAiCompatibleProvider', () => {
  const fetchMock = jest.fn()
  beforeEach(() => { fetchMock.mockReset(); (global as any).fetch = fetchMock })
  const provider = () => createOpenAiCompatibleProvider({ apiKey: 'fk', baseUrl: 'https://x.test/v1/' })
  const ok = (content: string) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) })

  it('posts a chat completion', async () => {
    fetchMock.mockResolvedValue(ok('hi'))
    expect(await provider().generate({ model: 'm', prompt: 'p', json: true, signal })).toBe('hi')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://x.test/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer fk')
    expect(init.signal).toBe(signal)
    const body = JSON.parse(init.body)
    expect(body).toMatchObject({ model: 'm', messages: [{ role: 'user', content: 'p' }], response_format: { type: 'json_object' } })
  })

  it('sends images as a data URL', async () => {
    fetchMock.mockResolvedValue(ok('hi'))
    await provider().generate({ model: 'm', prompt: 'p', image: { data: 'QUJD', mimeType: 'image/png' }, signal })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content).toEqual([
      { type: 'text', text: 'p' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } }
    ])
  })

  it('throws errors carrying the HTTP status', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, text: async () => 'slow down' })
    await expect(provider().generate({ model: 'm', prompt: 'p', signal })).rejects.toMatchObject({ status: 429 })
  })
})
