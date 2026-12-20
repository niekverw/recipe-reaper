export interface IngredientCategory {
  id: string
  name: string
  emoji: string
  sortOrder: number
}

export const INGREDIENT_CATEGORIES: Record<string, IngredientCategory> = {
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
  PERSONAL_CARE: {
    id: 'PERSONAL_CARE',
    name: 'Personal Care',
    emoji: '🧴',
    sortOrder: 14
  },
  OTHER: {
    id: 'OTHER',
    name: 'Other',
    emoji: '📦',
    sortOrder: 15
  }
}

/**
 * Get all categories sorted by sort order
 */
export function getAllCategories(): IngredientCategory[] {
  return Object.values(INGREDIENT_CATEGORIES).sort((a, b) => a.sortOrder - b.sortOrder)
}

/**
 * Get category by ID
 */
export function getCategoryById(id: string): IngredientCategory {
  // Stored ids from older/newer versions may be unknown; never look up inherited keys ("constructor").
  return Object.prototype.hasOwnProperty.call(INGREDIENT_CATEGORIES, id)
    ? INGREDIENT_CATEGORIES[id]
    : INGREDIENT_CATEGORIES.OTHER
}