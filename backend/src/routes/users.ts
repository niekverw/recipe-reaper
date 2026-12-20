import { Router } from 'express'
import { requireAuth } from '../middleware/auth'
import { userController } from '../controllers/userController'
import { accountChangeLimiter, dataExportLimiter, usernameLookupLimiter } from '../middleware/rateLimiters'
import { friendController } from '../controllers/friendController'

export const userRoutes = Router()

// Public (the signup form uses them): signed-in callers also get `current` for their own name
// GET /api/users/username-available?u= - { available, reason?, current? }
userRoutes.get('/username-available', usernameLookupLimiter, userController.usernameAvailable)

// GET /api/users/username-suggestion - { username }
userRoutes.get('/username-suggestion', usernameLookupLimiter, userController.usernameSuggestion)

// Everything below requires a signed-in user (not conditionalAuth, which is skipped in test mode)
userRoutes.use(requireAuth)

// PUT /api/users/me/username - { username } -> { username, user }
userRoutes.put('/me/username', userController.changeUsername)

// PUT /api/users/me/display-name - { displayName } -> { displayName, user }
userRoutes.put('/me/display-name', userController.changeDisplayName)

// PUT /api/users/me/email - { email: string | null, currentPassword } -> { user }
userRoutes.put('/me/email', accountChangeLimiter, userController.changeEmail)

// GET /api/users/me/export - JSON download of all the user's data (attachment)
userRoutes.get('/me/export', dataExportLimiter, userController.exportData)

// DELETE /api/users/me - { currentPassword?, confirmUsername } -> 204; deletes the account and all its data
userRoutes.delete('/me', accountChangeLimiter, userController.deleteAccount)

// GET /api/users/search?q= - { results: [{ username, status, requestId? }] }
userRoutes.get('/search', friendController.searchUsers)
