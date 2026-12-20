import { describe, expect, it } from '@jest/globals'
import { getCategorizer } from '../src'
import type { CategoryId, IngredientLanguage } from '../src'

type Case = [language: IngredientLanguage, input: string, category: CategoryId]

const CASES: Case[] = [
  // plain dark chocolate is a snack, baking chocolate stays baking
  ['nl', '100 g pure chocolade', 'SNACKS_BEVERAGES'],
  ['nl', '100 g bakchocolade', 'BAKING'],
  ['de', '100 g Zartbitterschokolade', 'SNACKS_BEVERAGES'],
  ['de', '100 g Kochschokolade', 'BAKING'],
  ['fr', '100 g chocolat noir', 'SNACKS_BEVERAGES'],
  ['fr', '100 g chocolat à cuire', 'BAKING'],
  ['es', '100 g chocolate negro', 'SNACKS_BEVERAGES'],
  ['es', '100 g chocolate para repostería', 'BAKING'],
  ['it', '100 g cioccolato fondente', 'SNACKS_BEVERAGES'],
  ['it', '100 g cioccolato da cucina', 'BAKING'],
  ['en', '100 g dark chocolate', 'SNACKS_BEVERAGES'],
  ['nl', 'rozijnen', 'SNACKS_BEVERAGES'],
  // canned legumes, dry legumes, pasta and rice
  ['en', '1 can chickpeas', 'CANNED_JARRED'],
  ['en', '1 jar lentils', 'CANNED_JARRED'],
  ['en', '200 g lentils', 'GRAINS_PASTA'],
  ['en', '1 can rice', 'GRAINS_PASTA'],
  ['en', '500 g pasta', 'GRAINS_PASTA'],
  ['nl', '1 blik kikkererwten', 'CANNED_JARRED'],
  ['nl', '1 blik linzen', 'CANNED_JARRED'],
  ['nl', '400 g linzen', 'GRAINS_PASTA'],
  ['nl', '300 g basmatirijst', 'GRAINS_PASTA'],
  ['de', '1 Dose Kichererbsen', 'CANNED_JARRED'],
  ['de', '1 Glas Linsen', 'CANNED_JARRED'],
  ['de', '200 g Linsen', 'GRAINS_PASTA'],
  ['fr', '1 boîte de pois chiches', 'CANNED_JARRED'],
  ['fr', '1 boîte de lentilles', 'CANNED_JARRED'],
  ['fr', '500 g de pâtes', 'GRAINS_PASTA'],
  ['es', '1 lata de garbanzos', 'CANNED_JARRED'],
  ['es', '1 bote de lentejas', 'CANNED_JARRED'],
  ['es', '200 g lentejas', 'GRAINS_PASTA'],
  ['it', '1 lattina di ceci', 'CANNED_JARRED'],
  ['it', '1 barattolo di lenticchie', 'CANNED_JARRED'],
  ['it', '200 g ceci', 'GRAINS_PASTA'],
  // English
  ['en', 'steak', 'MEAT_SEAFOOD'],
  ['en', 'tuna steak', 'MEAT_SEAFOOD'],
  ['en', 'steak sauce', 'PANTRY'],
  ['en', '1 red pepper, diced', 'PRODUCE'],
  ['en', '2 green peppers', 'PRODUCE'],
  ['en', 'red pepper flakes', 'SPICES_HERBS'],
  ['en', 'crushed red pepper', 'SPICES_HERBS'],
  ['en', 'pepperoni', 'MEAT_SEAFOOD'],
  ['en', 'pepperoni pizza', 'FROZEN'],
  ['en', 'butter beans', 'CANNED_JARRED'],
  ['en', 'black beans', 'CANNED_JARRED'],
  ['en', 'peppercorns', 'SPICES_HERBS'],
  ['en', 'squid ink pasta', 'GRAINS_PASTA'],
  // generic words per language
  ['nl', 'eidooier', 'DAIRY_EGGS'], ['nl', '2 eiwitten', 'DAIRY_EGGS'], ['nl', 'eigeel', 'DAIRY_EGGS'],
  ['nl', 'kipgehakt', 'MEAT_SEAFOOD'], ['nl', 'chocola', 'SNACKS_BEVERAGES'], ['nl', 'wijn', 'SNACKS_BEVERAGES'],
  ['nl', 'bonen', 'CANNED_JARRED'], ['nl', 'wijnazijn', 'PANTRY'], ['nl', 'sperziebonen', 'PRODUCE'],
  ['it', 'tuorlo', 'DAIRY_EGGS'], ['it', '2 albumi', 'DAIRY_EGGS'], ['it', 'vino', 'SNACKS_BEVERAGES'],
  ['de', 'Wein', 'SNACKS_BEVERAGES'], ['de', 'Bohnen', 'CANNED_JARRED'], ['de', 'Wurst', 'MEAT_SEAFOOD'],
  ['de', 'Weinessig', 'PANTRY'],
  ['fr', 'vin', 'SNACKS_BEVERAGES'], ['fr', 'huile', 'PANTRY'], ['fr', 'vinaigre de vin', 'PANTRY'],
  ['es', 'vino', 'SNACKS_BEVERAGES'], ['es', 'aceite', 'PANTRY'], ['es', 'aceite de oliva', 'PANTRY']
]

describe('consistency and generic words', () => {
  it.each(CASES)('%s: %s -> %s', (language, input, category) => {
    expect(getCategorizer(language).categorizeIngredient(input).category.id).toBe(category)
  })

  it('keeps specific entries over the new generic words', () => {
    expect(getCategorizer('es').categorizeIngredient('aceite de oliva').displayName).toBe('Aceite de oliva')
    expect(getCategorizer('nl').categorizeIngredient('wijnazijn').displayName).toBe('Azijn')
    expect(getCategorizer('en').categorizeIngredient('red pepper flakes').displayName).toBe('Crushed Red Pepper')
  })

  it('warms all languages quickly after the first use', () => {
    const start = Date.now()
    for (const language of ['en', 'nl', 'de', 'fr', 'es', 'it'] as const) getCategorizer(language).categorizeIngredient('1 ui')
    expect(Date.now() - start).toBeLessThan(2000)
  })
})
