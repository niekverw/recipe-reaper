import type { LlmProvider, LlmRequest } from '../types'

const httpError = (status: number, message: string) => Object.assign(new Error(message), { status })

/** Chat-completions client for any OpenAI-compatible API (Groq, OpenRouter, ...). */
export function createOpenAiCompatibleProvider(opts: { name?: string; apiKey: string; baseUrl: string }): LlmProvider {
  const baseUrl = opts.baseUrl.replace(/\/+$/, '')
  return {
    name: opts.name || 'fallback',
    async generate({ model, prompt, image, json, signal }: LlmRequest): Promise<string> {
      let content: unknown = prompt
      if (image) {
        const b64 = typeof image.data === 'string' ? image.data : image.data.toString('base64')
        content = [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${b64}` } }
        ]
      }
      const body: Record<string, unknown> = { model, messages: [{ role: 'user', content }], temperature: 0.2 }
      if (json) body.response_format = { type: 'json_object' }

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify(body),
        signal
      })
      if (!res.ok) {
        const text = (await res.text().catch(() => '')).slice(0, 200)
        throw httpError(res.status, `AI fallback request failed (${res.status}): ${text}`)
      }
      const data = await res.json() as { choices?: { message?: { content?: string } }[] }
      return data.choices?.[0]?.message?.content || ''
    }
  }
}
