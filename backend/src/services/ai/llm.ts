import { getAiConfig, AiConfig } from '../../config/ai'
import { logger } from '../../utils/logger'
import { createGeminiProvider } from './providers/geminiProvider'
import { createOpenAiCompatibleProvider } from './providers/openAiCompatibleProvider'
import { AiConfigError, AiRateLimitError, AiUnavailableError, classifyAiError } from './errors'
import type { LlmProvider } from './types'

export interface GenerateRequest {
  prompt: string
  image?: { data: Buffer | string; mimeType: string }
  json?: boolean
  /** Short name for logs, e.g. "recipe parsing". */
  label: string
}

interface Attempt {
  provider: LlmProvider
  model: string
}

export const RATE_LIMIT_COOLDOWN_MS = 10 * 60 * 1000

const cooldownUntil = new Map<string, number>()
let providers: { gemini?: LlmProvider; fallback?: LlmProvider } | null = null
let chainLogged = false

export function resetLlmForTests(): void {
  cooldownUntil.clear()
  providers = null
  chainLogged = false
}

const cooledDown = (model: string) => (cooldownUntil.get(model) ?? 0) > Date.now()

function getProviders(cfg: AiConfig) {
  if (!providers) {
    providers = {
      gemini: cfg.geminiApiKey ? createGeminiProvider(cfg.geminiApiKey) : undefined,
      fallback: cfg.fallback.apiKey
        ? createOpenAiCompatibleProvider({ apiKey: cfg.fallback.apiKey, baseUrl: cfg.fallback.baseUrl })
        : undefined
    }
  }
  return providers
}

function buildAttempts(cfg: AiConfig, hasImage: boolean): Attempt[] {
  const p = getProviders(cfg)
  const attempts: Attempt[] = []
  if (p.gemini) cfg.geminiModels.forEach(model => attempts.push({ provider: p.gemini!, model }))
  // Text-only fallback model is skipped for image requests; those use the vision model.
  if (p.fallback) attempts.push({ provider: p.fallback, model: hasImage ? cfg.fallback.visionModel : cfg.fallback.model })
  // Recently rate-limited models go last (still tried if everything else fails).
  return [...attempts.filter(a => !cooledDown(a.model)), ...attempts.filter(a => cooledDown(a.model))]
}

const stripFences = (s: string) => s.trim().replace(/^```[a-z]*\s*\n?/i, '').replace(/\n?```\s*$/, '').trim()

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(Object.assign(new Error('AI request timed out'), { name: 'AbortError' }))
    if (signal.aborted) return onAbort()
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      v => { signal.removeEventListener('abort', onAbort); resolve(v) },
      e => { signal.removeEventListener('abort', onAbort); reject(e) }
    )
  })
}

/**
 * Run a prompt through the ordered model chain (Gemini models, then the OpenAI-compatible fallback).
 * Rate-limited / overloaded / timed-out / unknown models move on to the next model; other errors throw.
 */
export async function generate(req: GenerateRequest): Promise<string> {
  const cfg = getAiConfig()
  const attempts = buildAttempts(cfg, !!req.image)
  if (!chainLogged) {
    chainLogged = true
    logger.info(`[ai] model chain: ${attempts.map(a => `${a.provider.name}:${a.model}`).join(' -> ') || '(none configured)'}`)
  }
  if (!attempts.length) throw new AiConfigError()

  const start = Date.now()
  const deadline = start + cfg.requestBudgetMs
  const failures: string[] = []
  const skipProviders = new Set<string>()
  let lastOtherError: unknown

  for (const { provider, model } of attempts) {
    if (skipProviders.has(provider.name)) continue
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      logger.warn(`[ai] ${req.label}: request budget of ${cfg.requestBudgetMs}ms exhausted`)
      failures.push('timeout')
      break
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(cfg.attemptTimeoutMs, remaining))
    const t0 = Date.now()
    try {
      const raw = await abortable(
        provider.generate({ model, prompt: req.prompt, image: req.image, json: req.json, signal: controller.signal }),
        controller.signal
      )
      const text = stripFences(raw || '')
      if (!text) {
        logger.warn(`[ai] ${req.label}: ${model} returned an empty response, trying next`)
        failures.push('other')
        continue
      }
      logger.info(`[ai] ${req.label} answered by ${model} in ${Date.now() - t0}ms`)
      return text
    } catch (err) {
      const kind = controller.signal.aborted ? 'timeout' : classifyAiError(err)
      if (kind === 'other') {
        // Model-specific rejections (e.g. a 400 for a feature one model lacks) shouldn't sink the chain
        logger.warn(`[ai] ${req.label}: ${model} failed (${err instanceof Error ? err.message.slice(0, 160) : String(err)}), trying next`)
        lastOtherError = err
      } else if (kind === 'auth') {
        logger.error(`[ai] ${req.label}: ${provider.name} rejected credentials (${model}); skipping its models`)
        skipProviders.add(provider.name)
      } else {
        logger.warn(`[ai] ${req.label}: ${model} ${kind}, trying next`)
        if (kind === 'rate_limit') cooldownUntil.set(model, Date.now() + RATE_LIMIT_COOLDOWN_MS)
      }
      failures.push(kind)
    } finally {
      clearTimeout(timer)
    }
  }

  if (failures.length && failures.every(f => f === 'rate_limit')) throw new AiRateLimitError()
  if (failures.length && failures.every(f => f === 'auth')) throw new AiConfigError()
  // Every model rejected the request itself: surface the real error (likely a prompt/input problem)
  if (lastOtherError && failures.every(f => f === 'other')) throw lastOtherError
  throw new AiUnavailableError()
}
