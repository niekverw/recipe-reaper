import { Request, Response, NextFunction } from 'express'
import { commentModel, Comment, COMMENT_MAX_LENGTH } from '../models/commentModel'
import { recipeModel } from '../models/recipeModel'
import { friendshipModel } from '../models/friendshipModel'
import { authorizationService } from '../services/authorizationService'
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
async function nameVisibleTo(user: User, comments: Comment[]): Promise<Set<string>> {
  const visible = new Set<string>()
  if (!user.householdId) return visible
  for (const id of new Set(comments.map(c => c.householdId).filter((h): h is string => Boolean(h)))) {
    if (id === user.householdId || await friendshipModel.areFriends(user.householdId, id)) visible.add(id)
  }
  return visible
}

/** The public shape of a comment; `canDelete` is for the signed-in viewer. */
function present(comment: Comment, user: User, isHouseholdMember: boolean, nameVisible: Set<string>) {
  return {
    id: comment.id,
    username: comment.username,
    ...(comment.householdId && nameVisible.has(comment.householdId) ? { displayName: comment.displayName } : {}),
    body: comment.body,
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

  // POST /api/recipes/:id/comments { body } - 201 { comment }
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user as User
      const access = await recipeForCommenter(user, req.params.id)
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
      // Count characters the way Postgres does (code points), not UTF-16 units
      const length = [...body].length
      if (length < 1 || length > COMMENT_MAX_LENGTH) {
        throw createError(`A comment must be between 1 and ${COMMENT_MAX_LENGTH} characters`, 400)
      }
      const comment = await commentModel.create(req.params.id, user.id, body)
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
      res.status(204).end()
    } catch (error) {
      next(error)
    }
  }
}
