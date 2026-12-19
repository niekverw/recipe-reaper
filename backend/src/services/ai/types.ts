export interface LlmRequest {
  model: string
  prompt: string
  image?: { data: Buffer | string; mimeType: string }
  json?: boolean
  signal: AbortSignal
}

export interface LlmProvider {
  name: string
  generate(req: LlmRequest): Promise<string>
}
