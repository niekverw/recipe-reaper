import type { CategoryId, IngredientCategory } from './types'

const categories = {
  PRODUCE: {
    id: 'PRODUCE',
    name: 'Produce',
    emoji: '🥬',
    sortOrder: 1
  },
  MEAT_SEAFOOD: {
    id: 'MEAT_SEAFOOD',
    name: 'Meat & Seafood',
    emoji: '🥩',
    sortOrder: 2
  },
  DAIRY_EGGS: {
    id: 'DAIRY_EGGS',
    name: 'Dairy & Eggs',
    emoji: '🥛',
    sortOrder: 3
  },
  PANTRY: {
    id: 'PANTRY',
    name: 'Pantry',
    emoji: '🥄',
    sortOrder: 4
  },
  SPICES_HERBS: {
    id: 'SPICES_HERBS',
    name: 'Spices & Herbs',
    emoji: '🌿',
    sortOrder: 5
  },
  BAKING: {
    id: 'BAKING',
    name: 'Baking',
    emoji: '🧁',
    sortOrder: 6
  },
  BREAKFAST_SPREADS: {
    id: 'BREAKFAST_SPREADS',
    name: 'Breakfast & Spreads',
    emoji: '🍯',
    sortOrder: 7
  },
  WORLD_FOODS: {
    id: 'WORLD_FOODS',
    name: 'World Foods',
    emoji: '🌏',
    sortOrder: 8
  },
  CANNED_JARRED: {
    id: 'CANNED_JARRED',
    name: 'Canned & Jarred',
    emoji: '🥫',
    sortOrder: 9
  },
  FROZEN: {
    id: 'FROZEN',
    name: 'Frozen',
    emoji: '🧊',
    sortOrder: 10
  },
  BAKERY: {
    id: 'BAKERY',
    name: 'Bakery',
    emoji: '🍞',
    sortOrder: 11
  },
  GRAINS_PASTA: {
    id: 'GRAINS_PASTA',
    name: 'Grains & Pasta',
    emoji: '🍝',
    sortOrder: 12
  },
  SNACKS_BEVERAGES: {
    id: 'SNACKS_BEVERAGES',
    name: 'Snacks & Beverages',
    emoji: '🥤',
    sortOrder: 13
  },
  OTHER: {
    id: 'OTHER',
    name: 'Other',
    emoji: '📦',
    sortOrder: 14
  }
} as const satisfies Record<CategoryId, IngredientCategory>

for (const category of Object.values(categories)) {
  Object.freeze(category)
}

/**
 * All built-in categories keyed by id. The object and every category in it
 * are frozen, so the shared instances returned in results cannot be mutated.
 */
export const INGREDIENT_CATEGORIES: Readonly<Record<CategoryId, IngredientCategory>> =
  Object.freeze(categories)

/**
 * Rank used only to break ties between matching entries of different
 * categories (lower wins). It is deliberately independent of `sortOrder`: it
 * keeps the ranking of the original ten categories, so adding or reordering
 * store sections never changes which entry wins. The four categories split
 * off from `PANTRY` rank like `PANTRY`.
 */
export const TIE_BREAK_RANK: Readonly<Record<CategoryId, number>> = Object.freeze({
  PRODUCE: 1,
  MEAT_SEAFOOD: 2,
  DAIRY_EGGS: 3,
  PANTRY: 4,
  SPICES_HERBS: 4,
  BAKING: 4,
  BREAKFAST_SPREADS: 4,
  WORLD_FOODS: 4,
  CANNED_JARRED: 5,
  FROZEN: 6,
  BAKERY: 7,
  GRAINS_PASTA: 8,
  SNACKS_BEVERAGES: 9,
  OTHER: 10
})

/**
 * Categories that "dried"/"powder"/"ground" words boost: everything that used
 * to be part of `PANTRY`.
 */
export const DRY_GOODS_CATEGORIES: readonly CategoryId[] = Object.freeze([
  'PANTRY', 'SPICES_HERBS', 'BAKING', 'BREAKFAST_SPREADS', 'WORLD_FOODS'
])
