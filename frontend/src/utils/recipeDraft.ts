import type { Recipe } from '../services/api'

/** Builds the prefill payload for the add-recipe page when copying an own recipe. */
export function toRecipeDraft(recipe: Recipe) {
  return {
    name: `${recipe.name} (Copy)`,
    description: recipe.description,
    prepTimeMinutes: recipe.prepTimeMinutes,
    cookTimeMinutes: recipe.cookTimeMinutes,
    totalTimeMinutes: recipe.totalTimeMinutes,
    servings: recipe.servings,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    image: recipe.image,
    sourceUrl: recipe.sourceUrl
  }
}
