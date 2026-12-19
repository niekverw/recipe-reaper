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
   * The household a recipe belongs to: its OWNER's current household, not recipes.household_id
   * (which is often null, and stale once the owner has left a household).
   * Falls back to recipes.household_id only when the recipe has no owner.
   */
  private async recipeHouseholdId(recipe: RecipeAccessInfo): Promise<string | undefined> {
    if (recipe.userId) {
      const owner = await userModel.findById(recipe.userId)
      return owner?.household_id || undefined
    }
    return recipe.householdId
  }

  /**
   * Check if a (possibly anonymous) user can view a recipe.
   * Order: owner, same household, public, then the share token ("anyone with the link").
   * Friend households (phases 3/4) get added between the household check and the public check.
   * Callers answer 404 (not 403) when this is false, so private recipe ids aren't confirmed.
   */
  async canViewRecipe(
    user: User | undefined,
    recipe: RecipeAccessInfo,
    shareToken?: unknown
  ): Promise<boolean> {
    if (user && recipe.userId && recipe.userId === user.id) {
      return true
    }
    if (user?.householdId && (await this.recipeHouseholdId(recipe)) === user.householdId) {
      return true
    }
    // TODO(phase 3/4): friend household AND visibility in ('friends','public') -> true
    if (recipe.isPublic) {
      return true
    }
    return Boolean(
      recipe.shareToken && typeof shareToken === 'string' && tokensMatch(shareToken, recipe.shareToken)
    )
  }
}

// Export singleton instance
export const authorizationService = new AuthorizationService()
