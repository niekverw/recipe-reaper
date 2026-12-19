import { Router } from 'express'
import { requireAuth } from '../middleware/auth'
import { friendController } from '../controllers/friendController'

export const friendRoutes = Router()

// The only anonymous route: preview of a shared friend link (also exempted in requireSignedInForApi)
friendRoutes.get('/link/:code', friendController.previewLink)

// Everything below always requires a signed-in user (not conditionalAuth, which is skipped in test mode)
friendRoutes.use(requireAuth)

friendRoutes.get('/', friendController.list)
friendRoutes.post('/requests', friendController.sendRequest)
friendRoutes.post('/requests/:id/accept', friendController.accept)
friendRoutes.post('/requests/:id/decline', friendController.decline)
friendRoutes.get('/code', friendController.getCode)
friendRoutes.post('/link/:code', friendController.acceptLink)
friendRoutes.get('/suggestions', friendController.suggestions)
friendRoutes.get('/:householdId/recipes', friendController.friendRecipes)
friendRoutes.delete('/:householdId', friendController.unfriend)
