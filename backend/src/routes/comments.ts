import { Router } from 'express'
import { requireAuth } from '../middleware/auth'
import { commentController } from '../controllers/commentController'

export const commentRoutes = Router()

// Always requires a signed-in user (not conditionalAuth, which is skipped in test mode)
commentRoutes.delete('/:id', requireAuth, commentController.remove)
commentRoutes.get('/:id/image', requireAuth, commentController.image)
