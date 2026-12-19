/**
 * AI configuration: env is read once (lazily) and cached. Tests call resetAiConfigForTests().
 */
export const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemma-4-31b-it'
]

export interface AiConfig {
  geminiApiKey?: string
  /** Ordered Gemini model chain (first is tried first). */
  geminiModels: string[]
  fallback: {
    apiKey?: string
    baseUrl: string
    /** Text-only model. */
    model: string
    /** Model used for image requests. */
    visionModel: string
  }
  /** Total time budget for one generate() call. */
  requestBudgetMs: number
  /** Max time for a single model attempt (also capped by the remaining budget). */
  attemptTimeoutMs: number
}

const list = (v?: string): string[] => (v || '').split(',').map(s => s.trim()).filter(Boolean)

const positiveInt = (v: string | undefined, dflt: number): number => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : dflt
}

function load(env: NodeJS.ProcessEnv): AiConfig {
  let geminiModels = list(env.GEMINI_MODELS)
  if (!geminiModels.length) {
    const legacy = env.GEMINI_MODEL?.trim()
    geminiModels = legacy
      ? [legacy, ...DEFAULT_GEMINI_MODELS.filter(m => m !== legacy)]
      : [...DEFAULT_GEMINI_MODELS]
  }
  return {
    geminiApiKey: env.GEMINI_API_KEY?.trim() || undefined,
    geminiModels,
    fallback: {
      apiKey: env.AI_FALLBACK_API_KEY?.trim() || undefined,
      baseUrl: (env.AI_FALLBACK_BASE_URL?.trim() || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
      model: env.AI_FALLBACK_MODEL?.trim() || 'openai/gpt-oss-120b',
      visionModel: env.AI_FALLBACK_VISION_MODEL?.trim() || 'qwen/qwen3.8-27b'
    },
    requestBudgetMs: positiveInt(env.AI_REQUEST_BUDGET_MS, 90_000),
    attemptTimeoutMs: positiveInt(env.AI_ATTEMPT_TIMEOUT_MS, 60_000)
  }
}

let cached: AiConfig | null = null

export function getAiConfig(): AiConfig {
  if (!cached) cached = load(process.env)
  return cached
}

export function resetAiConfigForTests(): void {
  cached = null
}
