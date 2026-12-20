import { Request, Response, NextFunction } from 'express'
import { commentModel, Comment, COMMENT_MAX_LENGTH, commentImageUrl } from '../models/commentModel'
import { recipeModel } from '../models/recipeModel'
import { friendshipModel } from '../models/friendshipModel'
import { authorizationService } from '../services/authorizationService'
import { commentPhotoService, commentPhotoPath } from '../services/commentPhotoService'
import { createError } from '../middleware/errorHandler'
import { User } from '../types/user'

/**
 * Everyone who may not comment (strangers, share-token holders, former friends, ...) gets the same 404 as a
 * missing recipe, so nothing is revealed about the recipe or its comments.
 * Delete: the comment's author, or any member of the recipe's household. An author who has lost access to the
 * recipe (unfriended, moved household) can no longer delete: they get 404 like everyone else without access.
 */
async function recipeForCommenter(user: User, recipeId: string) {
  const access = await recipeModel.getAccessInfo(recipeId)
  if (!access || !(await authorizationService.canCommentOnRecipe(user, access))) {
    throw createError('Recipe not found', 404)
  }
  return access
}

/**
 * Households whose members' display names the viewer may see: their own and their friends'. Everyone else who can
 * read a comment (a friend of the owner who is not a friend of the commenter) only gets the @username.
 */
function nameVisibleTo(user: User, comments: Comment[]): Promise<Set<string>> {
  return friendshipModel.nameVisibleHouseholds(user.householdId, comments.map(c => c.householdId))
}

/** The public shape of a comment; `canDelete` is for the signed-in viewer. */
function present(comment: Comment, user: User, isHouseholdMember: boolean, nameVisible: Set<string>) {
  return {
    id: comment.id,
    username: comment.username,
    ...(comment.householdId && nameVisible.has(comment.householdId) ? { displayName: comment.displayName } : {}),
    body: comment.body,
    ...(comment.imageId ? { imageUrl: commentImageUrl(comment.id) } : {}),
    createdAt: comment.createdAt,
    canDelete: isHouseholdMember || comment.userId === user.id
  }
}

export const commentController = {
  // GET /api/recipes/:id/comments - { comments }, oldest first
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User
      const access = await recipeForCommenter(user, req.params.id)
      const isMember = await authorizationService.canEditRecipe(user, access.userId, access.householdId)
      const comments = await commentModel.listForRecipe(req.params.id)
      const visible = await nameVisibleTo(user, comments)
      res.json({ comments: comments.map(c => present(c, user, isMember, visible)) })
    } catch (error) {
      next(error)
    }
  },

  // POST /api/recipes/:id/comments { body } or multipart (body, photo) - 201 { comment }; text, photo or both
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User
      const access = await recipeForCommenter(user, req.params.id)
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
      // Count characters the way Postgres does (code points), not UTF-16 units
      const length = [...body].length
      const file = req.file as Express.Multer.File | undefined
      if (length > COMMENT_MAX_LENGTH || (length < 1 && !file)) {
        throw createError(`A comment needs a photo or between 1 and ${COMMENT_MAX_LENGTH} characters`, 400)
      }
      let imageId: string | null = null
      if (file) {
        try {
          imageId = await commentPhotoService.store(file.buffer, file.originalname)
        } catch {
          throw createError('That file could not be read as a photo', 400)
        }
      }
      let comment: Comment
      try {
        comment = await commentModel.create(req.params.id, user.id, body, imageId)
      } catch (error) {
        await commentPhotoService.remove([imageId])
        throw error
      }
      const isMember = await authorizationService.canEditRecipe(user, access.userId, access.householdId)
      res.status(201).json({ comment: present(comment, user, isMember, await nameVisibleTo(user, [comment])) })
    } catch (error) {
      next(error)
    }
  },

  // DELETE /api/comments/:id
  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User
      const comment = await commentModel.findById(req.params.id)
      if (!comment) throw createError('Comment not found', 404)
      const access = await recipeForCommenter(user, comment.recipeId)
      const isMember = await authorizationService.canEditRecipe(user, access.userId, access.householdId)
      if (!isMember && comment.userId !== user.id) {
        throw createError('You can only delete your own comments', 403)
      }
      await commentModel.delete(comment.id)
      await commentPhotoService.remove([comment.imageId])
      res.status(204).end()
    } catch (error) {
      next(error)
    }
  },

  // GET /api/comments/:id/image - the photo, for anyone who may read the comment (404 for everyone else)
  async image(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User
      const comment = await commentModel.findById(req.params.id)
      if (!comment) throw createError('Photo not found', 404)
      await recipeForCommenter(user, comment.recipeId)
      const path = comment.imageId ? commentPhotoPath(comment.imageId) : null
      if (!path) throw createError('Photo not found', 404)
      // Never in a shared cache; the photo of a comment never changes
      res.setHeader('Cache-Control', 'private, max-age=86400')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.type('image/jpeg')
      res.sendFile(path, error => {
        if (error && !res.headersSent) next(createError('Photo not found', 404))
      })
    } catch (error) {
      next(error)
    }
  }
}
