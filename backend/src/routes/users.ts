import { Router } from 'express'
import { requireAuth } from '../middleware/auth'
import { userController } from '../controllers/userController'
import { friendController } from '../controllers/friendController'

export const userRoutes = Router()

// Always requires a signed-in user (not conditionalAuth, which is skipped in test mode)
userRoutes.use(requireAuth)

// GET /api/users/username-available?u= - { available, reason?, current? }
userRoutes.get('/username-available', userController.usernameAvailable)

// GET /api/users/username-suggestion - { username }
userRoutes.get('/username-suggestion', userController.usernameSuggestion)

// PUT /api/users/me/username - { username } -> { username, user }
userRoutes.put('/me/username', userController.changeUsername)

// PUT /api/users/me/display-name - { displayName } -> { displayName, user }
userRoutes.put('/me/display-name', userController.changeDisplayName)

// GET /api/users/search?q= - { results: [{ username, status, requestId? }] }
userRoutes.get('/search', friendController.searchUsers)
