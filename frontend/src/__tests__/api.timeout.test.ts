import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { apiService } from '../services/api'
import { friendsApi } from '../services/friendsApi'
import { NetworkError } from '../offline/errors'

const fetchMock = () => globalThis.fetch as unknown as ReturnType<typeof vi.fn>
const aborted = () => new DOMException('Aborted', 'AbortError')
/** A server that accepts the request and never answers. */
const hang = (_url: string, init?: RequestInit) => new Promise((_, reject) => {
  init?.signal?.addEventListener('abort', () => reject(aborted()))
})

beforeEach(() => { vi.useFakeTimers(); fetchMock().mockReset() })
afterEach(() => { vi.useRealTimers() })

const settle = (p: Promise<unknown>) => {
  const result: { error?: unknown; done: boolean } = { done: false }
  void p.then(() => { result.done = true }, e => { result.done = true; result.error = e })
  return result
}

describe('request timeouts', () => {
  it('a GET gives up after 12s as a NetworkError', async () => {
    fetchMock().mockImplementation(hang)
    for (const run of [() => apiService.getShoppingList(), () => friendsApi.list()]) {
      const result = settle(run())
      await vi.advanceTimersByTimeAsync(11_999)
      expect(result.done).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(result.error).toBeInstanceOf(NetworkError)
    }
  })

  it('covers a body that never arrives', async () => {
    fetchMock().mockImplementation(async (_url: string, init: RequestInit) => ({
      ok: true, status: 200, headers: new Headers(),
      json: () => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(aborted()))),
    }))
    const result = settle(apiService.getShoppingList())
    await vi.advanceTimersByTimeAsync(12_000)
    expect(result.error).toBeInstanceOf(NetworkError)
  })

  it('keyed (outbox) writes give up after 20s, other writes never', async () => {
    fetchMock().mockImplementation(hang)
    const outboxSend = settle(apiService.updateShoppingListItem('a', { isCompleted: true }, { idempotencyKey: 'k' }))
    const aiImport = settle(apiService.parseRecipeFromTextGemini('soup'))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(outboxSend.error).toBeInstanceOf(NetworkError)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(aiImport.done).toBe(false)
  })

  it("keeps the caller's own abort working", async () => {
    fetchMock().mockImplementation(hang)
    const controller = new AbortController()
    const result = settle(apiService.scrapeRecipeFromUrl('https://x', undefined, undefined, undefined, controller.signal))
    controller.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect((result.error as Error).name).toBe('AbortError')
  })
})
