import { timingSafeEqual } from 'crypto'
import { userModel } from '../models/userModel'
import { friendshipModel } from '../models/friendshipModel'
import type { RecipeAccessInfo } from '../models/recipeModel'
import { User } from '../types/user'

/** Constant-time comparison of a presented share token with the stored one. */
function tokensMatch(presented: string, expected: string): boolean {
  const a = Buffer.from(presented)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Service for handling authorization logic
 */
export class AuthorizationService {
  /**
   * Check if a user has access to a recipe through household membership: the recipe's OWNER is a current
   * member of the user's household. recipes.household_id is ignored (it goes stale when the owner leaves a
   * household); it is only used for a recipe that has no owner at all.
   */
  async userHasHouseholdAccess(
    user: User,
    recipeOwnerId?: string,
    recipeHouseholdId?: string
  ): Promise<boolean> {
    if (!user.householdId) {
      return false
    }
    const ownerHousehold = await this.recipeHouseholdId({ userId: recipeOwnerId, householdId: recipeHouseholdId })
    return ownerHousehold === user.householdId
  }

  /**
   * Check if user can edit a recipe
   * @param user - Current user
   * @param recipeUserId - ID of recipe owner
   * @param recipeHouseholdId - ID of recipe's household
   * @returns True if user can edit the recipe
   */
  async canEditRecipe(
    user: User,
    recipeUserId?: string,
    recipeHouseholdId?: string
  ): Promise<boolean> {
    // User owns the recipe
    if (recipeUserId === user.id) {
      return true
    }

    // Check household access
    return await this.userHasHouseholdAccess(user, recipeUserId, recipeHouseholdId)
  }

  /**
   * The household a recipe belongs to: its OWNER's current household, not recipes.household_id
   * (which is often null, and stale once the owner has left a household).
   * Falls back to recipes.household_id only when the recipe has no owner.
   */
  async recipeHouseholdId(recipe: { userId?: string; householdId?: string }): Promise<string | undefined> {
    if (recipe.userId) {
      const owner = await userModel.findById(recipe.userId)
      return owner?.household_id || undefined
    }
    return recipe.householdId
  }

  /**
   * Check if a (possibly anonymous) user can view a recipe.
   * Order: owner, same household, friend household (accepted friendship, visibility friends or public),
   * public, then the share token ("anyone with the link"; view and copy only).
   * Friendship is checked against the owner's CURRENT household, so unfriending or moving household takes
   * effect immediately. Callers answer 404 (not 403) when this is false, so private recipe ids aren't confirmed.
   */
  async canViewRecipe(
    user: User | undefined,
    recipe: RecipeAccessInfo,
    shareToken?: unknown
  ): Promise<boolean> {
    if (recipe.visibility === 'public') {
      return true
    }
    if (user && recipe.userId && recipe.userId === user.id) {
      return true
    }
    if (user?.householdId) {
      const ownerHouseholdId = await this.recipeHouseholdId(recipe)
      if (ownerHouseholdId === user.householdId) {
        return true
      }
      if (
        recipe.visibility === 'friends' &&
        ownerHouseholdId &&
        (await friendshipModel.areFriends(user.householdId, ownerHouseholdId))
      ) {
        return true
      }
    }
    return Boolean(
      recipe.shareToken && typeof shareToken === 'string' && tokensMatch(shareToken, recipe.shareToken)
    )
  }

  /**
   * Comments: the viewer may view the recipe (share tokens do not count, D2) AND is in the recipe's household
   * (its owner's CURRENT household) or in an accepted friend household of it. A stranger on a Public recipe may
   * view it but not comment. Callers answer 404 when this is false.
   */
  async canCommentOnRecipe(user: User | undefined, recipe: RecipeAccessInfo): Promise<boolean> {
    if (!user || !(await this.canViewRecipe(user, recipe))) {
      return false
    }
    if (recipe.userId === user.id) {
      return true
    }
    if (!user.householdId) {
      return false
    }
    const ownerHouseholdId = await this.recipeHouseholdId(recipe)
    return (
      ownerHouseholdId === user.householdId ||
      Boolean(ownerHouseholdId && (await friendshipModel.areFriends(user.householdId, ownerHouseholdId)))
    )
  }
}

// Export singleton instance
export const authorizationService = new AuthorizationService()
