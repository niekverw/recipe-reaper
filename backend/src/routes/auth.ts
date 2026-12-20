import { Router } from 'express'
import { authController } from '../controllers/authController'
import {
  passwordLimiter, loginLimiter, loginIpLimiter, registerLimiter, accountChangeLimiter
} from '../middleware/rateLimiters'

export const authRoutes = Router()

// POST /auth/register - Register new user
authRoutes.post('/register', registerLimiter, authController.register)

// POST /auth/login - Login user
authRoutes.post('/login', loginIpLimiter, loginLimiter, authController.login)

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
authRoutes.post('/change-password', accountChangeLimiter, authController.changePassword)
