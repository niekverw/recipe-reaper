import { describe, expect, it } from '@jest/globals'
import {
  IngredientCategorizer,
  SUPPORTED_LANGUAGES,
  getBuiltInMappings,
  getCategorizer,
  ingredientCategorizer,
  isSupportedLanguage,
  resolveLanguage,
  DEFAULT_INGREDIENT_MAPPINGS
} from '../src'
import type { CategoryId, IngredientLanguage } from '../src'
import { findCompoundRanges, findWholeWordIndex, foldText, foldWithMap } from '../src/text'

const cat = (language: IngredientLanguage, text: string): CategoryId =>
  getCategorizer(language).categorizeIngredient(text).category.id
const name = (language: IngredientLanguage, text: string): string =>
  getCategorizer(language).categorizeIngredient(text).displayName

describe('language option', () => {
  it('supports en, nl, de, fr, es, it', () => {
    expect([...SUPPORTED_LANGUAGES]).toEqual(['en', 'nl', 'de', 'fr', 'es', 'it'])
    expect(isSupportedLanguage('nl')).toBe(true)
    expect(isSupportedLanguage('xx')).toBe(false)
    expect(isSupportedLanguage(undefined)).toBe(false)
  })

  it('defaults to English and keeps the default instance English', () => {
    expect(new IngredientCategorizer().language).toBe('en')
    expect(ingredientCategorizer.language).toBe('en')
    expect(new IngredientCategorizer().categorizeIngredient('2 cups flour').category.id).toBe('BAKING')
    expect(DEFAULT_INGREDIENT_MAPPINGS).toBe(getBuiltInMappings('en'))
  })

  it('throws a clear RangeError for an unsupported language', () => {
    expect(() => new IngredientCategorizer({ language: 'xx' as IngredientLanguage })).toThrow(RangeError)
    expect(() => new IngredientCategorizer({ language: 'xx' as IngredientLanguage })).toThrow(/unsupported language "xx".*en, nl, de, fr, es, it/)
    expect(() => new IngredientCategorizer({ language: '' as IngredientLanguage })).toThrow(RangeError)
    expect(() => getBuiltInMappings('xx' as IngredientLanguage)).toThrow(RangeError)
  })

  it('accepts the language code case-insensitively', () => {
    expect(new IngredientCategorizer({ language: 'NL' as IngredientLanguage }).language).toBe('nl')
  })

  it('does not translate: each language has its own data', () => {
    expect(cat('nl', 'tomaten')).toBe('PRODUCE')
    expect(cat('en', 'tomaten')).not.toBe('PRODUCE')
    expect(cat('nl', 'flour')).not.toBe('GRAINS_PASTA')
  })

  it('exposes frozen built-in data per language', () => {
    for (const language of SUPPORTED_LANGUAGES) {
      const mappings = getBuiltInMappings(language)
      expect(mappings.length).toBeGreaterThan(300)
      expect(Object.isFrozen(mappings)).toBe(true)
      expect(Object.isFrozen(mappings[0])).toBe(true)
    }
  })

  it('combines with extendMappings (extension wins over the language data)', () => {
    const categorizer = new IngredientCategorizer({
      language: 'nl',
      extendMappings: [{ displayName: 'Stroopwafel', category: 'BAKERY', keywords: ['stroopwafel', 'stroopwafels', 'kaas'] }]
    })
    expect(categorizer.categorizeIngredient('2 stroopwafels').category.id).toBe('BAKERY')
    expect(categorizer.categorizeIngredient('200 g kaas').displayName).toBe('Stroopwafel')
    expect(categorizer.categorizeIngredient('200 g tomaten').category.id).toBe('PRODUCE')
  })

  it('combines with mappings (replaces the data, keeps the language rules)', () => {
    const categorizer = new IngredientCategorizer({
      language: 'fr',
      mappings: [{ displayName: 'Épinards', category: 'PRODUCE', keywords: ['épinard', 'épinards'] }]
    })
    expect(categorizer.categorizeIngredient('200 g d\'epinards').category.id).toBe('PRODUCE')
    expect(categorizer.categorizeIngredient('200 g de tomates').category.id).toBe('OTHER')
    // French pattern words still work with custom data
    expect(categorizer.categorizeIngredient('200 g d\'épinards surgelés').category.id).toBe('FROZEN')
    expect(categorizer.categorizeIngredient('200 g d\'épinards surgelés').displayName).toBe('Épinards')
  })

  it('does not apply English pluralization to other languages', () => {
    const categorizer = new IngredientCategorizer({
      language: 'nl',
      mappings: [{ displayName: 'Test', category: 'PANTRY', keywords: ['bus'] }]
    })
    expect(categorizer.categorizeIngredient('bus').category.id).toBe('PANTRY')
    // English would also match the generated plural "buses"
    expect(categorizer.categorizeIngredient('buses').category.id).toBe('OTHER')
    expect(new IngredientCategorizer({
      mappings: [{ displayName: 'Test', category: 'PANTRY', keywords: ['bus'] }]
    }).categorizeIngredient('buses').category.id).toBe('PANTRY')
  })
})

describe('getCategorizer', () => {
  it('returns cached instances per language', () => {
    expect(getCategorizer('nl')).toBe(getCategorizer('nl'))
    expect(getCategorizer('nl')).not.toBe(getCategorizer('de'))
    expect(getCategorizer('nl').language).toBe('nl')
  })

  it('normalizes loose language tags', () => {
    expect(getCategorizer('NL')).toBe(getCategorizer('nl'))
    expect(getCategorizer('nl-BE')).toBe(getCategorizer('nl'))
    expect(getCategorizer('de_AT')).toBe(getCategorizer('de'))
    expect(resolveLanguage(' fr-CA ')).toBe('fr')
    expect(resolveLanguage('xx')).toBeNull()
    expect(resolveLanguage(null)).toBeNull()
  })

  it('falls back to English for missing or unsupported languages', () => {
    expect(getCategorizer()).toBe(ingredientCategorizer)
    expect(getCategorizer(null)).toBe(ingredientCategorizer)
    expect(getCategorizer('')).toBe(ingredientCategorizer)
    expect(getCategorizer('xx')).toBe(ingredientCategorizer)
    expect(getCategorizer('en')).toBe(ingredientCategorizer)
  })
})

describe('Unicode-aware whole-word matching', () => {
  it('finds words that start or end with accented letters', () => {
    expect(findWholeWordIndex('une tasse de café noir', 'café')).toBe(13)
    expect(findWholeWordIndex('cafés', 'café')).toBe(-1)
    expect(findWholeWordIndex('un purée', 'purée')).toBe(3)
    expect(findWholeWordIndex('éclair', 'clair')).toBe(-1)
    expect(findWholeWordIndex('maïs', 'ma')).toBe(-1)
    expect(findWholeWordIndex('2 jamón', 'jamón')).toBe(2)
    expect(findWholeWordIndex('1ñ', 'ñ')).toBe(-1)
    expect(findWholeWordIndex('(jamón)', 'jamón')).toBe(1)
  })

  it.each([
    ['fr', '1 boîte de maïs', 'CANNED_JARRED'],
    ['fr', 'paté', 'MEAT_SEAFOOD'],
    ['fr', 'un café', 'SNACKS_BEVERAGES'],
    ['es', '100 g de jamón', 'MEAT_SEAFOOD'],
    ['es', '1 piña', 'PRODUCE'],
    ['de', 'Käse', 'DAIRY_EGGS'],
    ['de', 'Müsli', 'BREAKFAST_SPREADS'],
    ['de', 'Hähnchen', 'MEAT_SEAFOOD'],
    ['de', '1 kg Süßkartoffeln', 'PRODUCE'],
    ['it', 'un caffè', 'SNACKS_BEVERAGES']
  ] as Array<[IngredientLanguage, string, CategoryId]>)('%s: "%s" → %s', (language, text, expected) => {
    expect(cat(language, text)).toBe(expected)
  })
})

describe('diacritic folding', () => {
  it('folds accents, ligatures and ß', () => {
    expect(foldText('Crème Fraîche')).toBe('creme fraiche')
    expect(foldText('Straße')).toBe('strasse')
    expect(foldText('œuf Æble')).toBe('oeuf aeble')
    expect(foldText('jalapeño')).toBe('jalapeno')
    expect(foldText('d’huile')).toBe("d'huile")
    expect(foldText('plain ASCII')).toBe('plain ascii')
    // decomposed input (e + combining acute) folds the same
    expect(foldText('cafe\u0301')).toBe('cafe')
  })

  it('maps folded characters back to the original text', () => {
    const { folded, starts, ends } = foldWithMap('Œuf café')
    expect(folded).toBe('oeuf cafe')
    expect(starts[0]).toBe(0)
    expect(starts[1]).toBe(0) // "oe" both come from "Œ"
    expect(ends[1]).toBe(1)
    expect(starts[folded.length - 1]).toBe(7)
  })

  it.each([
    ['fr', 'creme fraiche', 'crème fraîche'],
    ['fr', '1 boite de mais', '1 boîte de maïs'],
    ['es', 'jamon serrano', 'jamón serrano'],
    ['es', 'platano', 'plátano'],
    ['de', 'Hahnchenbrust', 'Hähnchenbrust'],
    ['de', 'Kase', 'Käse'],
    ['it', 'caffe', 'caffè'],
    ['it', 'peperoncino', 'peperoncino'],
    ['en', 'jalapeno', 'jalapeño']
  ] as Array<[IngredientLanguage, string, string]>)('%s: "%s" and "%s" categorize the same', (language, plain, accented) => {
    const a = getCategorizer(language).categorizeIngredient(plain)
    const b = getCategorizer(language).categorizeIngredient(accented)
    expect(a.category.id).not.toBe('OTHER')
    expect(a.category.id).toBe(b.category.id)
  })

  it('keeps accents in display names', () => {
    expect(name('fr', 'creme fraiche')).toBe('Crème fraîche épaisse')
    expect(name('es', 'jamon serrano')).toBe('Jamón serrano')
  })

  it('keeps accents in the display name of pattern-only matches', () => {
    // no ingredient entry: the original spelling stays, the pattern word is removed
    const result = getCategorizer('fr').categorizeIngredient('Zzyzxé surgelé')
    expect(result.category.id).toBe('FROZEN')
    expect(result.displayName).toBe('Zzyzxé')
  })

  it('treats umlaut transliterations as separate keywords from the data', () => {
    expect(cat('de', 'Hähnchenbrust')).toBe('MEAT_SEAFOOD')
    expect(cat('de', 'Haehnchenbrust')).toBe('MEAT_SEAFOOD')
    expect(cat('de', 'Olivenöl')).toBe('PANTRY')
    expect(cat('de', 'Olivenoel')).toBe('PANTRY')
  })
})

describe('minced meat is not a "ground" spice', () => {
  it.each([
    ['en', '1 lb ground beef'],
    ['en', '500 g ground pork'],
    ['en', '1 lb ground chicken'],
    ['en', '1 lb ground turkey'],
    ['nl', '500 g gemalen rundergehakt'],
    ['nl', '500 g gehakt'],
    ['de', '500 g gemahlenes Rindfleisch'],
    ['de', '500 g Hackfleisch'],
    ['fr', '500 g de viande hachée'],
    ['fr', '300 g de bœuf haché'],
    ['es', '500 g carne molida'],
    ['es', '500 g de carne picada'],
    ['es', '300 g de carne molida de cerdo'],
    ['it', '500 g carne macinata'],
    ['it', '300 g macinato di manzo'],
    ['it', '300 g di macinato di maiale'],
    ['it', '300 g di carne macinata di vitello']
  ] as Array<[IngredientLanguage, string]>)('%s: "%s" stays MEAT_SEAFOOD', (language, text) => {
    expect(cat(language, text)).toBe('MEAT_SEAFOOD')
  })

  it('sends ground spices and dried herbs to spices, dried produce to the pantry', () => {
    expect(cat('en', '1 tsp ground cumin')).toBe('SPICES_HERBS')
    expect(cat('en', '1 tsp ground ginger')).toBe('SPICES_HERBS')
    expect(cat('en', '2 tbsp dried basil')).toBe('SPICES_HERBS')
    expect(cat('nl', '2 tl gemalen gember')).toBe('SPICES_HERBS')
    expect(cat('de', '1 TL gemahlener Ingwer')).toBe('SPICES_HERBS')
    expect(cat('fr', '1 c. à café de gingembre moulu')).toBe('SPICES_HERBS')
    expect(cat('es', '1 cucharadita de jengibre molido')).toBe('SPICES_HERBS')
    expect(cat('it', '1 cucchiaino di zenzero macinato')).toBe('SPICES_HERBS')
  })

  it('"en poudre" / powder pattern words do not change dairy or sugar', () => {
    expect(cat('fr', '2 c. à soupe de sucre en poudre')).toBe('BAKING')
    expect(cat('fr', '200 g de lait en poudre')).toBe('DAIRY_EGGS')
    expect(cat('es', '2 cucharadas de leche en polvo')).toBe('DAIRY_EGGS')
    expect(cat('it', '100 g di latte in polvere')).toBe('DAIRY_EGGS')
    expect(cat('en', '1 cup powdered sugar')).toBe('BAKING')
  })

  it('canned and frozen meat/fish is still re-categorized', () => {
    expect(cat('en', '1 can tuna')).toBe('CANNED_JARRED')
    expect(cat('en', '1 lb frozen shrimp')).toBe('FROZEN')
    expect(cat('nl', '1 blik tonijn')).toBe('CANNED_JARRED')
    expect(cat('fr', '300 g de crevettes surgelées')).toBe('FROZEN')
    expect(cat('it', '200 g di gamberi surgelati')).toBe('FROZEN')
  })
})

describe('longest match wins', () => {
  it.each([
    ['fr', 'pommes de terre', 'Pommes de terre'],
    ['fr', '1 kg de pommes de terre', 'Pommes de terre'],
    ['fr', '4 pommes', 'Pommes'],
    ['es', 'plátano macho', 'Plátanos machos'],
    ['es', '2 plátanos', 'Plátanos'],
    ['es', 'aceite de oliva', 'Aceite de oliva'],
    ['it', 'olio di semi', 'Olio di semi'],
    ['it', 'olio extravergine d\'oliva', 'Olio d\'oliva'],
    ['de', 'Süßkartoffeln', 'Süßkartoffeln'],
    ['de', 'Kartoffeln', 'Kartoffeln'],
    ['nl', 'zoete aardappel', 'Zoete aardappel'],
    ['nl', 'aardappelen', 'Aardappelen'],
    ['en', 'sweet potato', 'Sweet Potatoes'],
    ['en', 'sausage', 'Sausage']
  ] as Array<[IngredientLanguage, string, string]>)('%s: "%s" → %s', (language, text, expected) => {
    expect(name(language, text)).toBe(expected)
  })
})

describe('Dutch and German compound words', () => {
  it('detects pattern words at the start or end of a compound', () => {
    expect(findCompoundRanges('diepvriesgarnalen', 'diepvries')).toEqual([[0, 9]])
    expect(findCompoundRanges('zongedroogde tomaten', 'gedroogde')).toEqual([[3, 12]])
    expect(findCompoundRanges('diepvries', 'diepvries')).toEqual([])
    expect(findCompoundRanges('invriezen', 'vries')).toEqual([])
  })

  it.each([
    ['nl', '300 g diepvriesgarnalen', 'FROZEN'],
    ['nl', 'diepvriesbroccoli', 'FROZEN'],
    ['nl', '1 zak diepvriesspinazie', 'FROZEN'],
    ['nl', '100 g zongedroogde tomaten', 'CANNED_JARRED'],
    ['nl', '2 tl grofgemalen peper', 'SPICES_HERBS'],
    ['de', '250 g Tiefkühlerbsen', 'FROZEN'],
    ['de', '300 g Tiefkühlspinat', 'FROZEN'],
    ['de', 'Tiefkühlbroccoli', 'FROZEN'],
    ['de', '1 EL feingemahlener Pfeffer', 'SPICES_HERBS'],
    ['de', '1 Pck. Dosentomaten', 'CANNED_JARRED']
  ] as Array<[IngredientLanguage, string, CategoryId]>)('%s: "%s" → %s', (language, text, expected) => {
    expect(cat(language, text)).toBe(expected)
  })

  it('removes the pattern part from the display name of a pattern-only match', () => {
    expect(getCategorizer('nl').categorizeIngredient('Zzyzx diepvriesblokjes').displayName).toBe('Zzyzx Blokjes')
    expect(getCategorizer('nl').categorizeIngredient('Zzyzxdiepvries').displayName).toBe('Zzyzx')
  })

  it('does not use compound matching for "fresh" words or short pattern words', () => {
    // Frischkäse is cream cheese, not "fresh" produce
    expect(cat('de', '200 g Frischkäse')).toBe('DAIRY_EGGS')
    // "pot" is a jar word but must not match inside "potlood"
    expect(cat('nl', 'potlood')).toBe('OTHER')
    // "tk" is a frozen abbreviation, but only as a word
    expect(cat('de', 'Stück')).not.toBe('FROZEN')
  })

  it('does not apply compound matching to other languages', () => {
    const fr = getCategorizer('fr').categorizeIngredient('Zzyzxsurgelé')
    expect(fr.category.id).toBe('OTHER')
  })
})

describe('short keywords do not match inside unrelated words (non-English)', () => {
  it('italian "chia" is not found in "cucchiaio"', () => {
    expect(cat('it', '1 cucchiaio di zucchero')).toBe('BAKING')
    expect(name('it', '2 cucchiai')).not.toBe('Semi di chia')
    expect(cat('it', '2 cucchiai di semi di chia')).toBe('SNACKS_BEVERAGES')
  })
})

describe('English behaviour is unchanged', () => {
  it.each([
    ['1 lb ground beef', 'MEAT_SEAFOOD'],
    ['2 cans diced tomatoes', 'CANNED_JARRED'],
    ['frozen peas', 'FROZEN'],
    ['sun-dried tomatoes', 'CANNED_JARRED'],
    ['1 tsp ground cumin', 'SPICES_HERBS'],
    ['2 cups fresh basil', 'PRODUCE'],
    ['dried oregano', 'SPICES_HERBS'],
    ['1 cup chopped tomato', 'PRODUCE']
  ] as Array<[string, CategoryId]>)('"%s" → %s', (text, expected) => {
    expect(ingredientCategorizer.categorizeIngredient(text).category.id).toBe(expected)
  })

  it('finds the new English entries', () => {
    expect(cat('en', 'ham')).toBe('MEAT_SEAFOOD')
    expect(cat('en', '2 lb lamb chops')).toBe('MEAT_SEAFOOD')
    expect(cat('en', '1 lb sausage')).toBe('MEAT_SEAFOOD')
    expect(cat('en', '1 lb mussels')).toBe('MEAT_SEAFOOD')
    expect(cat('en', '1 can anchovies')).toBe('CANNED_JARRED')
    expect(cat('en', '1 tbsp tamarind paste')).toBe('WORLD_FOODS')
    expect(cat('en', '1 stalk lemongrass')).toBe('PRODUCE')
    expect(cat('en', '1 cup split peas')).toBe('GRAINS_PASTA')
    expect(cat('en', '2 tbsp tomato puree')).toBe('CANNED_JARRED')
    expect(cat('en', '1 cup fresh peas')).toBe('PRODUCE')
    expect(cat('en', '1 hamburger bun')).not.toBe('MEAT_SEAFOOD')
    expect(cat('en', '2 hot dog buns')).toBe('BAKERY')
    expect(cat('en', 'graham crackers')).toBe('SNACKS_BEVERAGES')
  })
})
