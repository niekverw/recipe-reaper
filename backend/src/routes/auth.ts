import { Router } from 'express'
import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { authController } from '../controllers/authController'

export const authRoutes = Router()

// Strict per-IP limit for password endpoints: blocks guessing and email spam
// (and keeps us inside the email provider's daily quota). Off in tests.
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  keyGenerator: (req) => {
    const rawIp = req.ip || req.socket.remoteAddress
    return rawIp ? ipKeyGenerator(rawIp) : 'unknown'
  },
  message: { error: { message: 'Too many attempts. Please try again in a few minutes.' } }
})


// POST /auth/register - Register new user
authRoutes.post('/register', authController.register)

// POST /auth/login - Login user
authRoutes.post('/login', authController.login)

// POST /auth/logout - Logout user
authRoutes.post('/logout', authController.logout)

// GET /auth/profile - Get current user profile
authRoutes.get('/profile', authController.profile)

// GET /auth/status - Check authentication status
authRoutes.get('/status', authController.status)

// GET /auth/google - Initiate Google OAuth
authRoutes.get('/google', authController.googleAuth)

// GET /auth/google/callback - Handle Google OAuth callback
authRoutes.get('/google/callback', authController.googleAuthCallback)

// PATCH /auth/translation-preference - Update user's default translation language
authRoutes.patch('/translation-preference', authController.updateTranslationPreference)

// POST /auth/forgot-password - Email a password reset link
authRoutes.post('/forgot-password', passwordLimiter, authController.forgotPassword)

// POST /auth/reset-password - Set a new password using a reset token
authRoutes.post('/reset-password', passwordLimiter, authController.resetPassword)

// POST /auth/change-password - Change the signed-in user's password
authRoutes.post('/change-password', passwordLimiter, authController.changePassword)
