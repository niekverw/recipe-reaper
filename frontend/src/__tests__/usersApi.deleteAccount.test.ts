import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usersApi } from '../services/usersApi'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const unauthorized = () => json(401, { error: { message: 'Authentication required' } })
const fetchMock = vi.fn()

beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => vi.unstubAllGlobals())

describe('usersApi.deleteAccount', () => {
  it('resolves on 204', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(usersApi.deleteAccount('ghoul', 'secret1')).resolves.toBeUndefined()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ confirmUsername: 'ghoul', currentPassword: 'secret1' })
  })

  it('does not report an expired session as a deleted account', async () => {
    fetchMock.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(json(200, { available: false, reason: 'taken' }))
    await expect(usersApi.deleteAccount('ghoul')).rejects.toThrow('Your session has ended')
  })

  it('does not report success when it cannot tell whether the account is gone', async () => {
    fetchMock.mockResolvedValueOnce(unauthorized()).mockRejectedValueOnce(new TypeError('offline'))
    await expect(usersApi.deleteAccount('ghoul')).rejects.toThrow('Your session has ended')
  })

  it('treats a retry as done when the account is really gone (lost response)', async () => {
    fetchMock.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(json(200, { available: true }))
    await expect(usersApi.deleteAccount('ghoul')).resolves.toBeUndefined()
  })

  it('passes on REAUTH_REQUIRED with its code', async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: { message: 'Please sign in with Google again', code: 'REAUTH_REQUIRED' } }))
    await expect(usersApi.deleteAccount('ghoul')).rejects.toMatchObject({ status: 403, code: 'REAUTH_REQUIRED' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
