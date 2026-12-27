import { Request, Response } from 'express'
import crypto from 'crypto'
import passport from 'passport'
import { userModel, mapUserRowToUser, UsernameTakenError, EmailTakenError } from '../models/userModel'
import { SUPPORTED_LANGUAGE_CODES } from '../config/languages'
import { CreateUserRequest } from '../types/user'
import { authService, AuthError } from '../services/authService'
import { logger } from '../utils/logger'
import { loginIdentifier } from '../utils/loginIdentifier'
import { validateEmail } from '../utils/email'
import { getFrontendUrl } from '../utils/frontendUrl'
import { isGoogleEnabled } from '../utils/googleConfig'

// Extend Express session to include OAuth state and PKCE
declare module 'express-session' {
  interface SessionData {
    oauthState?: string
    codeVerifier?: string
    /** ms epoch of the last real sign-in (password or Google); account deletion for Google-only accounts needs it recent */
    authAt?: number
  }
}

/** req.login that also stamps the session with the sign-in time (passport regenerates the session, so it's set after). */
const loginAndStamp = (req: Request, user: any, cb: (err?: any) => void, authAt: number = Date.now()) =>
  req.login(user, (err) => {
    if (!err && req.session) req.session.authAt = authAt
    cb(err)
  })

export const authController = {
  // Register new user
  async register(req: Request, res: Response) {
    try {
      const { username, email, password, displayName }: CreateUserRequest = req.body ?? {}

      // Validate registration data using auth service
      const validation = authService.validateRegistration(username, password, email, displayName)
      if (!validation.valid) {
        return res.status(400).json({
          error: { message: validation.error }
        })
      }

      // Register user using auth service
      const user = await authService.registerUser({ username, email, password, displayName })

      // Log the user in automatically
      loginAndStamp(req, user, (err) => {
        if (err) {
          logger.error('Auto-login failed after registration:', err)
          return res.status(201).json({
            message: 'User created successfully. Please log in.',
            user: { id: user.id, email: user.email, displayName: user.displayName, username: user.username }
          })
        }

        res.status(201).json({
          message: 'User created and logged in successfully',
          user: user
        })
      })
    } catch (error) {
      if (error instanceof UsernameTakenError || error instanceof EmailTakenError) {
        return res.status(400).json({ error: { message: error.message } })
      }
      logger.error('Registration error:', error)
      res.status(500).json({ error: { message: 'Failed to create user' } })
    }
  },

  // Login user
  async login(req: Request, res: Response) {
    // Legacy clients send { email } instead of { identifier }; passport-local only reads one field
    req.body = { ...req.body, identifier: loginIdentifier(req.body) }
    passport.authenticate('local', (err: any, user: any, info: any) => {
      if (err) {
        logger.error('Login error:', err)
        return res.status(500).json({
          error: { message: 'Login failed' }
        })
      }

      if (!user) {
        return res.status(401).json({
          error: { message: 'Invalid username/email or password' }
        })
      }

      loginAndStamp(req, user, (loginErr) => {
        if (loginErr) {
          logger.error('Session creation error:', loginErr)
          return res.status(500).json({
            error: { message: 'Failed to create session' }
          })
        }

        res.json({
          message: 'Login successful',
          user: user
        })
      })
    })(req, res)
  },

  // Logout user
  logout(req: Request, res: Response) {
    req.logout((err) => {
      if (err) {
        logger.error('Logout error:', err)
        return res.status(500).json({
          error: { message: 'Logout failed' }
        })
      }

      res.json({ message: 'Logout successful' })
    })
  },

  // Get current user
  profile(req: Request, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        error: { message: 'Not authenticated' }
      })
    }

    res.json({ user: req.user })
  },

  // Check authentication status
  status(req: Request, res: Response) {
    res.json({
      authenticated: !!req.user,
      user: req.user || null,
      googleEnabled: isGoogleEnabled()
    })
  },

  // Initiate Google OAuth
  googleAuth(req: Request, res: Response, next: any) {
    if (!isGoogleEnabled()) {
      return res.redirect(`${getFrontendUrl()}/login?error=google_disabled`)
    }

    // Generate cryptographically secure state parameter to prevent CSRF
    const state = crypto.randomBytes(32).toString('hex')
    req.session.oauthState = state

    // Handle PKCE parameters for enhanced security
    const { code_challenge, code_challenge_method, code_verifier } = req.query

    const options: any = {
      scope: ['profile', 'email'],
      state: state
    }

    // Add PKCE parameters if provided
    if (code_challenge && code_challenge_method === 'S256') {
      options.codeChallenge = code_challenge
      options.codeChallengeMethod = 'S256'

      // Store code verifier in session for token exchange
      if (code_verifier) {
        req.session.codeVerifier = code_verifier as string
      }
    }

    // Pass through query parameters like prompt=select_account
    if (req.query.prompt) {
      options.prompt = req.query.prompt
    }

    passport.authenticate('google', options)(req, res, next)
  },

  // Handle Google OAuth callback
  googleAuthCallback(req: Request, res: Response, next: any) {
    const frontendUrl = getFrontendUrl()

    if (!isGoogleEnabled()) {
      return res.redirect(`${frontendUrl}/login?error=google_disabled`)
    }

    // Validate OAuth state parameter to prevent CSRF attacks
    const { state } = req.query
    if (!state || state !== req.session.oauthState) {
      logger.error('OAuth state validation failed - possible CSRF attack')
      return res.redirect(`${frontendUrl}/login?error=invalid_state`)
    }

    // Clear the used state to prevent replay attacks
    delete req.session.oauthState
    // Clear the used code verifier for security
    delete req.session.codeVerifier

    logger.debug('=== GOOGLE CALLBACK DEBUG ===')
    logger.debug('NODE_ENV:', process.env.NODE_ENV)
    logger.debug('FRONTEND_URL:', process.env.FRONTEND_URL)
    logger.debug('Computed Frontend URL:', frontendUrl)
    logger.debug('Request path:', req.path)
    logger.debug('Request query keys:', Object.keys(req.query || {}))
    logger.debug('==============================')

    passport.authenticate('google', {
      failureRedirect: `${frontendUrl}/login?error=auth_failed`
    }, (err: any, user: any) => {
      logger.debug('=== PASSPORT CALLBACK DEBUG ===')
      logger.debug('Error:', err instanceof Error ? err.message : err)
      logger.debug('User:', user ? `${user.email} (${user.id})` : 'null')
      logger.debug('================================')

      if (err) {
        logger.error('Google auth error:', err)
        return res.redirect(`${frontendUrl}/login?error=auth_failed`)
      }
      if (!user) {
        logger.debug('No user returned from passport')
        return res.redirect(`${frontendUrl}/login?error=auth_failed`)
      }
      loginAndStamp(req, user, (loginErr) => {
        if (loginErr) {
          logger.error('Google login error:', loginErr)
          return res.redirect(`${frontendUrl}/login?error=login_failed`)
        }
        logger.debug('Login successful, redirecting to:', `${frontendUrl}/`)
        res.redirect(`${frontendUrl}/`)
      })
    })(req, res, next)
  },

  // Request a password reset email
  async forgotPassword(req: Request, res: Response) {
    const { email } = req.body ?? {}
    const invalid = validateEmail(email)
    if (invalid) {
      return res.status(400).json({ error: { message: invalid } })
    }
    try {
      await authService.requestPasswordReset(email)
    } catch (error) {
      logger.error('Forgot password error:', error)
    }
    // Same answer whether or not the account exists
    res.json({ message: "If an account exists for that email, we've sent a link to reset your password." })
  },

  // Set a new password with a reset token
  async resetPassword(req: Request, res: Response) {
    const { token, password } = req.body ?? {}
    try {
      await authService.resetPassword(token, password)
      res.json({ message: 'Your password has been reset. You can now sign in.' })
    } catch (error) {
      if (error instanceof AuthError) {
        return res.status(error.status).json({ error: { message: error.message } })
      }
      logger.error('Reset password error:', error)
      res.status(500).json({ error: { message: 'Failed to reset password' } })
    }
  },

  // Change (or set) the signed-in user's password
  async changePassword(req: Request, res: Response) {
    if (!req.user) {
      return res.status(401).json({ error: { message: 'Not authenticated' } })
    }
    const { currentPassword, newPassword } = req.body ?? {}
    try {
      await authService.changePassword((req.user as any).id, currentPassword, newPassword, req.sessionID)
      const updated = await userModel.findById((req.user as any).id)
      res.json({
        message: 'Password updated',
        user: updated ? mapUserRowToUser(updated) : req.user
      })
    } catch (error) {
      if (error instanceof AuthError) {
        return res.status(error.status).json({ error: { message: error.message } })
      }
      logger.error('Change password error:', error)
      res.status(500).json({ error: { message: 'Failed to change password' } })
    }
  },

  // Update user's translation preference
  async updateTranslationPreference(req: Request, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({
          error: { message: 'Not authenticated' }
        })
      }

        const { language } = req.body

        let normalizedLanguage: string | null = null

        if (language !== null && language !== undefined) {
          if (typeof language !== 'string') {
            return res.status(400).json({
              error: { message: 'Invalid language parameter' }
            })
          }

          const trimmed = language.trim().toLowerCase()

          if (trimmed.length === 0) {
            normalizedLanguage = null
          } else if (!SUPPORTED_LANGUAGE_CODES.has(trimmed)) {
            return res.status(400).json({
              error: { message: 'Unsupported language code' }
            })
          } else {
            normalizedLanguage = trimmed
          }
        }

        await userModel.updateTranslationPreference((req.user as any).id, normalizedLanguage)

        // Fetch updated user data
        const updatedUser = await userModel.findById((req.user as any).id)
      if (!updatedUser) {
        return res.status(404).json({
          error: { message: 'User not found' }
        })
      }

        const sessionUser = mapUserRowToUser(updatedUser)

        const previousAuthAt = req.session?.authAt // refreshing the session user is not a new sign-in
        await new Promise<void>((resolve, reject) => {
          loginAndStamp(req, sessionUser, (loginErr) => {
            if (loginErr) {
              reject(loginErr)
            } else {
              resolve()
            }
          }, previousAuthAt)
        })
        if (previousAuthAt === undefined && req.session) delete req.session.authAt

      res.json({
        message: 'Translation preference updated successfully',
          user: sessionUser
      })
    } catch (error) {
      logger.error('Update translation preference error:', error)
      res.status(500).json({
        error: { message: 'Failed to update translation preference' }
      })
    }
  }
}