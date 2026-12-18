import { describe, it, expect } from 'vitest'
import { filterAndSortRecipes } from '../utils/recipeFilters'
import type { Recipe } from '../services/api'

const make = (o: Partial<Recipe> & { id: string }): Recipe => ({
  name: o.id,
  description: '',
  prepTimeMinutes: 10,
  servings: 2,
  ingredients: [],
  instructions: [],
  isPublic: false,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  ...o
})

const base = { query: '', tags: [], sortBy: 'name' as const }

describe('filterAndSortRecipes', () => {
  const recipes = [
    make({ id: 'b', name: 'Banana Bread', description: 'sweet', tags: ['baking'], userId: 'u1', servings: 8, prepTimeMinutes: 60, createdAt: '2024-03-01T00:00:00Z' }),
    make({ id: 'a', name: 'Apple Pie', description: 'with cinnamon', tags: ['baking', 'dessert'], userId: 'u2', servings: 6, prepTimeMinutes: 20, totalTimeMinutes: 90, createdAt: '2024-02-01T00:00:00Z' }),
    make({ id: 'c', name: 'Carrot Soup', description: 'Banana-free', tags: ['soup'], userId: 'u1', servings: 4, prepTimeMinutes: 15, createdAt: '2024-04-01T00:00:00Z' })
  ]
  const ids = (r: Recipe[]) => r.map(x => x.id)

  it('returns all recipes sorted by name', () => {
    expect(ids(filterAndSortRecipes(recipes, base))).toEqual(['a', 'b', 'c'])
  })

  it('does not mutate the input', () => {
    const copy = [...recipes]
    filterAndSortRecipes(recipes, { ...base, sortBy: 'servings' })
    expect(recipes).toEqual(copy)
  })

  it('searches name and description case-insensitively', () => {
    expect(ids(filterAndSortRecipes(recipes, { ...base, query: 'banana' }))).toEqual(['b', 'c'])
    expect(ids(filterAndSortRecipes(recipes, { ...base, query: 'CINNAMON' }))).toEqual(['a'])
  })

  it('matches any of the selected tags (OR)', () => {
    expect(ids(filterAndSortRecipes(recipes, { ...base, tags: ['dessert', 'soup'] }))).toEqual(['a', 'c'])
  })

  it('filters to own recipes only when a user id is given', () => {
    expect(ids(filterAndSortRecipes(recipes, { ...base, onlyMineUserId: 'u1' }))).toEqual(['b', 'c'])
    expect(ids(filterAndSortRecipes(recipes, { ...base, onlyMineUserId: null }))).toHaveLength(3)
  })

  it('sorts by time (total, falling back to prep), servings and recent', () => {
    expect(ids(filterAndSortRecipes(recipes, { ...base, sortBy: 'time' }))).toEqual(['c', 'b', 'a'])
    expect(ids(filterAndSortRecipes(recipes, { ...base, sortBy: 'servings' }))).toEqual(['c', 'a', 'b'])
    expect(ids(filterAndSortRecipes(recipes, { ...base, sortBy: 'recent' }))).toEqual(['c', 'b', 'a'])
  })

  it('combines filters', () => {
    expect(ids(filterAndSortRecipes(recipes, { query: 'banana', tags: ['baking'], onlyMineUserId: 'u1', sortBy: 'name' }))).toEqual(['b'])
  })
})
