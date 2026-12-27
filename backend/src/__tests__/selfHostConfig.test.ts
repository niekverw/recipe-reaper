import { authController } from '../controllers/authController'
import { getFrontendUrl } from '../utils/frontendUrl'
import { isGoogleEnabled } from '../utils/googleConfig'
import { sessionCookieSecurity } from '../utils/sessionCookie'

describe('session cookie', () => {
  const secure = { secure: true, sameSite: 'none' }
  const plain = { secure: false, sameSite: 'lax' }

  it.each([
    ['production', undefined, secure],
    ['production', '', secure],
    ['development', undefined, plain],
    ['development', '', plain],
    ['production', 'false', plain],
    ['production', ' FALSE ', plain],
    ['development', 'true', secure],
  ])('NODE_ENV=%s COOKIE_SECURE=%j', (NODE_ENV, COOKIE_SECURE, expected) => {
    expect(sessionCookieSecurity({ NODE_ENV, COOKIE_SECURE })).toEqual(expected)
  })
})

describe('without Google keys', () => {
  const env = { ...process.env }
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = ''
    process.env.GOOGLE_CLIENT_SECRET = '  '
  })
  afterAll(() => { process.env = env })

  it('loads passport without registering the Google strategy', () => {
    jest.isolateModules(() => {
      const fresh = require('../config/passport').default
      expect(fresh._strategy('local')).toBeDefined()
      expect(fresh._strategy('google')).toBeUndefined()
    })
  })

  it('needs both keys', () => {
    expect(isGoogleEnabled()).toBe(false)
    process.env.GOOGLE_CLIENT_ID = 'id'
    expect(isGoogleEnabled()).toBe(false)
    process.env.GOOGLE_CLIENT_SECRET = 'secret'
    expect(isGoogleEnabled()).toBe(true)
  })

  it.each(['googleAuth', 'googleAuthCallback'] as const)('%s redirects to the login page', route => {
    const res: any = { redirect: jest.fn() }
    authController[route]({ session: {}, query: {} } as any, res, jest.fn())
    expect(res.redirect).toHaveBeenCalledWith(`${getFrontendUrl()}/login?error=google_disabled`)
  })

  it('tells the client in the status response', () => {
    const res: any = { json: jest.fn() }
    authController.status({} as any, res)
    expect(res.json).toHaveBeenCalledWith({ authenticated: false, user: null, googleEnabled: false })
  })
})
