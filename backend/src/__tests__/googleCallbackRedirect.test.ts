import passport from 'passport'
import { authController } from '../controllers/authController'
import { getFrontendUrl } from '../utils/frontendUrl'

jest.mock('passport', () => ({ __esModule: true, default: { authenticate: jest.fn() } }))

describe('Google callback redirect', () => {
  const env = { ...process.env }
  afterEach(() => { process.env = { ...env } })
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'id'
    process.env.GOOGLE_CLIENT_SECRET = 'secret'
  })

  const run = () => {
    const req: any = {
      query: { state: 's1' },
      session: { oauthState: 's1', codeVerifier: 'v' },
      path: '/api/auth/google/callback',
      login: (_user: any, cb: (e?: any) => void) => cb()
    }
    const res: any = { redirect: jest.fn() }
    ;(passport.authenticate as jest.Mock).mockImplementation((_s: string, _o: any, cb: any) => () => cb(null, { id: 'u1', email: 'a@b.c' }))
    authController.googleAuthCallback(req, res, jest.fn())
    return res.redirect as jest.Mock
  }

  it('sends a signed-in user to the home page, not the removed /dashboard', () => {
    const redirect = run()
    expect(redirect).toHaveBeenCalledTimes(1)
    expect(redirect).toHaveBeenCalledWith(`${getFrontendUrl()}/`)
  })
})
