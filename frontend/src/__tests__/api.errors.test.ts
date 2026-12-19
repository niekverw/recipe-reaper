import { describe, it, expect, vi, afterEach } from 'vitest'
import { apiService } from '../services/api'
import { ApiError, NetworkError } from '../offline/errors'

const respond = (body: string, status: number, type: string) =>
  vi.fn().mockResolvedValue(new Response(body, { status, headers: { 'Content-Type': type } }))

afterEach(() => vi.unstubAllGlobals())

describe('apiService error handling', () => {
  it('sends tags as repeated params so commas survive', async () => {
    const f = respond('{"recipes":[],"total":0}', 200, 'application/json')
    vi.stubGlobal('fetch', f)
    await apiService.getRecipesPage({ tags: ['a,b', 'c'] })
    const url = new URL(String(f.mock.calls[0][0]), 'http://x')
    expect(url.searchParams.getAll('tags')).toEqual(['a,b', 'c'])
  })

  it('does not leak gateway HTML into the error message', async () => {
    vi.stubGlobal('fetch', respond('<html><body>Bad gateway</body></html>', 502, 'text/html'))
    const err = await apiService.getRecipesPage({}).catch(e => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(502)
    expect(err.message).not.toContain('<')
  })

  it('treats a 200 non-JSON body as a network error', async () => {
    vi.stubGlobal('fetch', respond('<html>portal</html>', 200, 'text/html'))
    await expect(apiService.getRecipesPage({})).rejects.toBeInstanceOf(NetworkError)
  })
})
