import { GoogleGenAI } from '@google/genai'
import type { LlmProvider, LlmRequest } from '../types'

export function createGeminiProvider(apiKey: string): LlmProvider {
  const client = new GoogleGenAI({ apiKey })
  return {
    name: 'gemini',
    async generate({ model, prompt, image, json, signal }: LlmRequest): Promise<string> {
      const base64 = image ? (typeof image.data === 'string' ? image.data : image.data.toString('base64')) : undefined
      const contents: any = image ? [prompt, { inlineData: { data: base64, mimeType: image.mimeType } }] : prompt
      const config: Record<string, unknown> = { abortSignal: signal }
      // gemma models may not support a JSON response mime type
      if (json && model.startsWith('gemini-')) config.responseMimeType = 'application/json'
      const response = await client.models.generateContent({ model, contents, config })
      return response.text || ''
    }
  }
}
