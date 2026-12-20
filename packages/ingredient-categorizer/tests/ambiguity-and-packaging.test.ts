import { describe, expect, it } from '@jest/globals'
import { IngredientCategorizer, getCategorizer } from '../src'
import type { CategoryId, IngredientLanguage } from '../src'

type Case = [input: string, category: CategoryId, displayName?: string]

const CASES: Record<IngredientLanguage, Case[]> = {
  en: [
    // Short keywords no longer match in the middle of other words
    ['1/2 cup grated parmigiano reggiano', 'DAIRY_EGGS', 'Parmesan'],
    ['2 ounces Parmigiano-Reggiano, grated', 'DAIRY_EGGS', 'Parmesan'],
    ['gemalen', 'OTHER'],
    ['sojasaus', 'OTHER'],
    ['neutral oil', 'PANTRY', 'Vegetable Oil'],
    ['1 tbsp neutral-flavored oil', 'PANTRY', 'Vegetable Oil'],
    // Plurals and word-start partials still work
    ['3 tomatoes', 'PRODUCE'],
    ['2 eggplants', 'PRODUCE'],
    ['2 eggs', 'DAIRY_EGGS'],
    ['1 egg', 'DAIRY_EGGS'],
    ['1 pint orange juice', 'SNACKS_BEVERAGES'],
    ['1 bottle of ale', 'SNACKS_BEVERAGES'],
    // Jars are jarred goods also for pantry entries; frozen dough is frozen
    ['1 jar salsa', 'CANNED_JARRED', 'Salsa'],
    ['1 jar sauerkraut', 'CANNED_JARRED', 'Sauerkraut'],
    ['sauerkraut', 'PANTRY', 'Sauerkraut'],
    ['1 sheet frozen puff pastry', 'FROZEN', 'Puff Pastry'],
    ['1 frozen pie crust', 'FROZEN', 'Pie Crust'],
    ['1 sheet puff pastry', 'BAKING', 'Puff Pastry'],
    ['1 jar fresh salsa', 'PANTRY', 'Salsa']
  ],
  nl: [
    // "gehakt" is minced meat, or "chopped" after another ingredient
    ['50 g pure chocolade, grof gehakt', 'SNACKS_BEVERAGES'],
    ['1 zakje ongezouten amandelen, gehakt', 'SNACKS_BEVERAGES', 'Amandelen'],
    ['verse peterselie, gehakt', 'PRODUCE', 'Peterselie'],
    ['500 g gehakt', 'MEAT_SEAFOOD', 'Rundergehakt'],
    ['gehakt', 'MEAT_SEAFOOD'],
    ['rundergehakt', 'MEAT_SEAFOOD'],
    ['500 g half-om-half gehakt', 'MEAT_SEAFOOD'],
    ['250 g gehakt met ui', 'MEAT_SEAFOOD'],
    ['1 ui, 500 g gehakt', 'MEAT_SEAFOOD'],
    ['500 g gehakt, 1 ui', 'MEAT_SEAFOOD'],
    ['gehakte tomaten', 'CANNED_JARRED'],
    ['50 ml appel azijn', 'PANTRY', 'Azijn'],
    ['50 ml appelazijn', 'PANTRY', 'Azijn'],
    ['2 appels', 'PRODUCE', 'Appels'],
    ['4 eierkoeken', 'BAKERY', 'Eierkoeken'],
    ['1 blik ananasstukjes (sap gereserveerd)', 'CANNED_JARRED', 'Ananas uit blik'],
    ['1 blik ananas', 'CANNED_JARRED'],
    ['8 plakjes bladerdeeg (diepvries)', 'FROZEN', 'Bladerdeeg'],
    ['1 pak diepvries bladerdeeg', 'FROZEN'],
    ['1 pak bladerdeeg', 'BAKING'],
    ['1 potje sambal', 'WORLD_FOODS', 'Sambal']
  ],
  de: [
    ['2 EL Öl zum Anbraten', 'PANTRY', 'Pflanzenöl'],
    ['2 EL Öl', 'PANTRY'],
    ['500 g Kasseler, ohne Knochen', 'MEAT_SEAFOOD', 'Kasseler'],
    ['2 Eigelb', 'DAIRY_EGGS', 'Eier'],
    ['3 Eiweiß', 'DAIRY_EGGS'],
    ['4 Eiweiss', 'DAIRY_EGGS'],
    ['1 Glas Sauerkraut', 'CANNED_JARRED', 'Sauerkraut'],
    ['500 g Sauerkraut', 'PANTRY', 'Sauerkraut'],
    ['50 g Walnusskerne, gehackt', 'SNACKS_BEVERAGES'],
    ['500 g Hackfleisch', 'MEAT_SEAFOOD'],
    ['1 Packung Weizeneiweiß', 'GRAINS_PASTA']
  ],
  fr: [
    ['1 litre de bouillon de volaille', 'CANNED_JARRED', 'Bouillon de poulet'],
    ['1 bouquet garni', 'SPICES_HERBS', 'Bouquet garni'],
    ['1 bouquet de coriandre', 'PRODUCE']
  ],
  es: [
    ['2 cucharadas de manteca', 'DAIRY_EGGS', 'Mantequilla'],
    ['200 g de manteca de cerdo', 'PANTRY', 'Manteca de cerdo'],
    ['1 tarro de dulce de leche', 'BREAKFAST_SPREADS', 'Dulce de leche'],
    ['1 frasco de mermelada', 'BREAKFAST_SPREADS', 'Mermelada'],
    ['1 bote de maíz', 'CANNED_JARRED'],
    ['200 g de dulce de leche', 'BREAKFAST_SPREADS', 'Dulce de leche']
  ],
  it: [
    ["250 g di lasagne all'uovo secche", 'GRAINS_PASTA', 'Pasta'],
    ['250 g di tagliatelle all’uovo', 'GRAINS_PASTA'],
    ['4 uova', 'DAIRY_EGGS'],
    ['500 g di macinato misto', 'MEAT_SEAFOOD', 'Carne macinata mista'],
    ['500 g di macinato di maiale', 'MEAT_SEAFOOD'],
    ['300 g di macinato di vitello', 'MEAT_SEAFOOD'],
    ['2 cucchiai di marsala', 'SNACKS_BEVERAGES', 'Marsala'],
    ['100 ml di vino bianco', 'SNACKS_BEVERAGES', 'Vino bianco'],
    ['100 ml di vino rosso', 'SNACKS_BEVERAGES', 'Vino rosso']
  ]
}

describe.each(Object.keys(CASES) as IngredientLanguage[])('round 2 fixes (%s)', language => {
  const categorizer = getCategorizer(language)
  it.each(CASES[language].map(([input, category, displayName]) => [input, category, displayName ?? null] as const))('%s → %s', (input, category, displayName) => {
    const result = categorizer.categorizeIngredient(input)
    expect(result.category.id).toBe(category)
    if (displayName) expect(result.displayName).toBe(displayName)
  })
})

describe('weakKeywords', () => {
  const mappings = [
    { displayName: 'Minced meat', category: 'MEAT_SEAFOOD' as const, keywords: ['rundergehakt'], weakKeywords: ['gehakt'] },
    { displayName: 'Almonds', category: 'SNACKS_BEVERAGES' as const, keywords: ['amandelen'] },
    { displayName: 'Onion', category: 'PRODUCE' as const, keywords: ['ui'] }
  ]
  const c = new IngredientCategorizer({ mappings })

  it('matches alone and when nothing precedes it', () => {
    expect(c.categorizeIngredient('gehakt').displayName).toBe('Minced meat')
    expect(c.categorizeIngredient('500 g gehakt met ui').displayName).toBe('Minced meat')
  })

  it('loses to another entry earlier in the line', () => {
    expect(c.categorizeIngredient('amandelen, gehakt').displayName).toBe('Almonds')
  })

  it('does not lose when a digit separates the two (a different ingredient)', () => {
    expect(c.categorizeIngredient('1 ui en 500 g gehakt').displayName).toBe('Minced meat')
  })

  it('only matches whole words (no partial match in "gehakte")', () => {
    expect(c.categorizeIngredient('gehakte kruiden').category.id).toBe('OTHER')
  })

  it('is validated', () => {
    expect(() => new IngredientCategorizer({
      mappings: [{ displayName: 'X', category: 'PANTRY', keywords: ['x'], weakKeywords: 'y' as unknown as string[] }]
    })).toThrow(TypeError)
  })
})
