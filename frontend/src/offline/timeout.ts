import { NetworkError } from './errors'

/** Reads (GET) give up after this long, so a server that never answers looks like being offline. */
export const GET_TIMEOUT_MS = 12_000
/** Outbox sends are idempotent, so they can be aborted and sent again. */
export const OUTBOX_TIMEOUT_MS = 20_000

/**
 * Run `fn` with an abort signal that fires after `ms` (throws NetworkError then). `fn` must include
 * reading the body. A caller's own signal keeps working; without `ms` it is passed through untouched.
 */
export async function withTimeout<T>(
  ms: number | undefined, signal: AbortSignal | null | undefined, fn: (signal: AbortSignal | undefined) => Promise<T>,
): Promise<T> {
  if (!ms) return fn(signal ?? undefined)
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, ms)
  const forward = () => controller.abort(signal?.reason)
  if (signal?.aborted) forward()
  else signal?.addEventListener('abort', forward, { once: true })
  try {
    return await fn(controller.signal)
  } catch (err) {
    if (timedOut) throw new NetworkError(undefined, { cause: err })
    throw err
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forward)
  }
}
