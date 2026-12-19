import { timingSafeEqual } from 'crypto'
import { userModel } from '../models/userModel'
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
   * Check if a user has access to a recipe through household membership
   * @param user - Current user
   * @param recipeOwnerId - ID of recipe owner
   * @param recipeHouseholdId - ID of recipe's household
   * @returns True if user has household access
   */
  async userHasHouseholdAccess(
    user: User,
    recipeOwnerId?: string,
    recipeHouseholdId?: string
  ): Promise<boolean> {
    if (!user.householdId) {
      return false
    }

    // Check if recipe is in user's household
    if (recipeHouseholdId && recipeHouseholdId === user.householdId) {
      return true
    }

    // Check if recipe owner is in user's household
    if (recipeOwnerId && recipeOwnerId !== user.id) {
      const owner = await userModel.findById(recipeOwnerId)
      if (owner && owner.household_id === user.householdId) {
        return true
      }
    }

    return false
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
   * Check if a (possibly anonymous) user can view a recipe. Allowed when the recipe is public,
   * was created before share links existed (legacy: plain id links keep working),
   * the caller presents the recipe's share token ("anyone with the link"),
   * or the caller is the owner or in the owner's household.
   */
  async canViewRecipe(
    user: User | undefined,
    recipe: RecipeAccessInfo,
    shareToken?: unknown
  ): Promise<boolean> {
    if (recipe.isPublic || recipe.legacyLinkAccess) {
      return true
    }
    if (recipe.shareToken && typeof shareToken === 'string' && tokensMatch(shareToken, recipe.shareToken)) {
      return true
    }
    if (!user) {
      return false
    }
    return await this.canEditRecipe(user, recipe.userId, recipe.householdId)
  }
}

// Export singleton instance
export const authorizationService = new AuthorizationService()
