import { describe, expect, it } from 'vitest'
import type { Recipe } from '../services/api'
import type { User } from '../types/user'
import { filterSaved, type SavedRecipesFilter } from './useSavedRecipes'

const recipe = (id: string, extra: Partial<Recipe>) => ({
  id, name: id, description: '', prepTimeMinutes: 10, servings: 4, ingredients: [], instructions: [], tags: [],
  visibility: 'household', userId: 'me', householdId: 'h1', createdAt: '2025-01-01', updatedAt: '2025-01-01', ...extra,
}) as Recipe

const user = { id: 'me', householdId: 'h1' } as User
const all = [
  recipe('Soup', { ingredients: ['3 leeks'], createdAt: '2025-01-02', totalTimeMinutes: 60 }),
  recipe('Pie', { userId: 'partner', tags: ['sweet'], createdAt: '2025-01-03', totalTimeMinutes: 30 }),
  recipe('Curry', { userId: 'x', householdId: 'h2', visibility: 'public', totalTimeMinutes: 45 }),
]
const names = (filter: Partial<SavedRecipesFilter>) =>
  filterSaved(all, user, { scope: 'my', search: '', tags: [], sortBy: 'recent', mine: false, ...filter }).map(r => r.name)

describe('filterSaved', () => {
  it('shows everything saved on the first tab, newest first', () => expect(names({})).toEqual(['Pie', 'Soup', 'Curry']))
  it('shows only recipes of others on the public tab', () => expect(names({ scope: 'public' })).toEqual(['Curry']))
  it('searches ingredients', () => expect(names({ search: ' LEEK ' })).toEqual(['Soup']))
  it('filters on tags and own recipes', () => {
    expect(names({ tags: ['sweet'] })).toEqual(['Pie'])
    expect(names({ mine: true })).toEqual(['Soup'])
  })
  it('sorts like the server', () => {
    expect(names({ sortBy: 'time' })).toEqual(['Pie', 'Curry', 'Soup'])
    expect(names({ sortBy: 'name' })).toEqual(['Curry', 'Pie', 'Soup'])
  })
})
