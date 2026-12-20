import { describe, expect, it } from '@jest/globals'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { IngredientCategorizer, INGREDIENT_CATEGORIES, getCategorizer } from '../src'
import { DRY_GOODS_CATEGORIES, TIE_BREAK_RANK } from '../src/categories'
import type { CategoryId, IngredientLanguage } from '../src'

const S = 'SPICES_HERBS'
const B = 'BAKING'
const BR = 'BREAKFAST_SPREADS'
const W = 'WORLD_FOODS'

type Case = [input: string, category: CategoryId]

// Several lines per new category and language. Equivalent items must land in the same section.
const CASES: Record<IngredientLanguage, Case[]> = {
  en: [
    ['1 tsp salt', S], ['1 tsp ground cumin', S], ['1 bouquet garni', S], ['2 tsp dried basil', S], ['1 tsp italian seasoning', S],
    ['1 cup flour', B], ['1 cup sugar', B], ['1 packet yeast', B], ['1 tsp baking powder', B], ['1 tsp vanilla extract', B], ['1 cup chocolate chips', B], ['200 g baking chocolate', B], ['1 tbsp almond paste', B], ['1 sheet puff pastry', B], ['1 package shortcrust pastry', B],
    ['1 jar strawberry jam', BR], ['2 tbsp honey', BR], ['1 jar peanut butter', BR], ['2 tbsp Nutella', BR], ['2 tbsp hagelslag', BR], ['1 cup rolled oats', BR], ['1 cup muesli', BR], ['1 cup granola', BR], ['2 tbsp maple syrup', BR],
    ['2 tbsp soy sauce', W], ['1 can coconut milk', W], ['100 g coconut cream', W], ['2 tbsp fish sauce', W], ['1 jar sambal', W], ['1 tbsp tahini', W], ['2 tbsp curry paste', W], ['1 tbsp miso', W], ['8 corn tortillas', W], ['8 taco shells', W], ['12 rice paper wrappers', W], ['1 sheet nori', W]
  ],
  nl: [
    ['1 tl zout', S], ['1 tl gemalen komijn', S], ['1 bouquet garni', S], ['2 tl gedroogde basilicum', S], ['1 tl paprikapoeder', S],
    ['200 g bloem', B], ['100 g suiker', B], ['1 zakje gist', B], ['1 tl bakpoeder', B], ['1 zakje vanillesuiker', B], ['100 g chocoladeschilfers', B], ['100 g bakchocolade', B], ['100 g amandelspijs', B], ['1 vel bladerdeeg', B], ['1 pak kruimeldeeg', B],
    ['1 pot jam', BR], ['1 el honing', BR], ['1 pot pindakaas', BR], ['1 el nutella', BR], ['2 el hagelslag', BR], ['2 el appelstroop', BR], ['100 g havermout', BR], ['100 g muesli', BR],
    ['2 el sojasaus', W], ['1 blik kokosmelk', W], ['1 pak kokosroom', W], ['2 el vissaus', W], ['1 potje sambal', W], ['2 el ketjap manis', W], ['1 el tahin', W], ['1 el currypasta', W], ['4 tortilla\'s', W], ['8 taco shells', W], ['10 rijstpapiervellen', W], ['1 vel nori', W]
  ],
  de: [
    ['1 TL Salz', S], ['1 TL gemahlener Kreuzkümmel', S], ['1 Bouquet garni', S], ['2 TL getrocknetes Basilikum', S], ['1 TL Paprikapulver', S],
    ['500 g Mehl', B], ['100 g Zucker', B], ['1 Päckchen Trockenhefe', B], ['1 Päckchen Backpulver', B], ['1 Päckchen Vanillezucker', B], ['100 g Schokotropfen', B], ['100 g Marzipan', B], ['1 Packung Blätterteig', B], ['1 Rolle Mürbeteig', B],
    ['1 Glas Honig', BR], ['1 Glas Marmelade', BR], ['1 Glas Erdnussbutter', BR], ['2 EL Nutella', BR], ['100 g Haferflocken', BR], ['100 g Müsli', BR],
    ['2 EL Sojasauce', W], ['1 Dose Kokosmilch', W], ['2 EL Fischsauce', W], ['1 Glas Sambal Oelek', W], ['1 EL Tahin', W], ['1 EL Currypaste', W], ['1 EL Miso', W], ['4 Tortillas', W], ['8 Taco Shells', W], ['10 Reispapier', W], ['1 Blatt Nori', W]
  ],
  fr: [
    ['1 c. à café de sel', S], ['1 c. à café de cumin moulu', S], ['1 bouquet garni', S], ['2 c. à café de basilic séché', S], ['1 c. à soupe d\'herbes de Provence', S],
    ['200 g de farine', B], ['100 g de sucre', B], ['1 sachet de levure chimique', B], ['1 sachet de sucre vanillé', B], ['100 g de pépites de chocolat', B], ['200 g de chocolat à cuire', B], ['100 g de pâte d\'amande', B], ['1 pâte feuilletée', B], ['1 pâte brisée', B],
    ['1 pot de miel', BR], ['1 pot de confiture', BR], ['1 pot de beurre de cacahuète', BR], ['2 c. à soupe de Nutella', BR], ['100 g de flocons d\'avoine', BR], ['100 g de muesli', BR],
    ['2 c. à soupe de sauce soja', W], ['1 boîte de lait de coco', W], ['2 c. à soupe de nuoc-mâm', W], ['1 pot de sambal', W], ['1 c. à soupe de tahini', W], ['1 c. à soupe de pâte de curry', W], ['1 c. à soupe de miso', W], ['4 tortillas', W], ['8 coques à tacos', W], ['10 feuilles de papier de riz', W], ['1 feuille de nori', W]
  ],
  es: [
    ['1 cucharadita de sal', S], ['1 cucharadita de comino molido', S], ['1 bouquet garni', S], ['2 cucharaditas de albahaca seca', S], ['1 cucharada de hierbas provenzales', S],
    ['200 g de harina', B], ['100 g de azúcar', B], ['1 sobre de levadura química', B], ['2 cucharadas de cacao en polvo', B], ['100 g de chispas de chocolate', B], ['200 g de chocolate para repostería', B], ['100 g de mazapán', B], ['1 lámina de hojaldre', B], ['1 masa quebrada', B],
    ['1 tarro de miel', BR], ['1 frasco de mermelada', BR], ['1 tarro de crema de cacahuete', BR], ['2 cucharadas de Nutella', BR], ['100 g de copos de avena', BR], ['100 g de muesli', BR], ['1 cucharada de dulce de leche', BR],
    ['2 cucharadas de salsa de soja', W], ['1 lata de leche de coco', W], ['2 cucharadas de salsa de pescado', W], ['1 tarro de sambal', W], ['1 cucharada de tahini', W], ['1 cucharada de pasta de curry', W], ['1 cucharada de miso', W], ['4 tortillas de maíz', W], ['8 taco shells', W], ['10 obleas de papel de arroz', W], ['1 hoja de nori', W]
  ],
  it: [
    ['1 cucchiaino di sale', S], ['1 cucchiaino di cumino macinato', S], ['1 bouquet garni', S], ['2 cucchiaini di basilico secco', S], ['1 foglia di alloro', S],
    ['500 g di farina 00', B], ['100 g di zucchero', B], ['1 bustina di lievito di birra', B], ['1 bustina di lievito per dolci', B], ['100 g di gocce di cioccolato', B], ['200 g di cioccolato da cucina', B], ['100 g di marzapane', B], ['1 rotolo di pasta sfoglia', B], ['1 rotolo di pasta frolla', B],
    ['1 barattolo di miele', BR], ['1 barattolo di marmellata', BR], ['1 barattolo di burro di arachidi', BR], ['2 cucchiai di Nutella', BR], ['100 g di fiocchi d\'avena', BR], ['100 g di muesli', BR],
    ['2 cucchiai di salsa di soia', W], ['1 lattina di latte di cocco', W], ['2 cucchiai di salsa di pesce', W], ['1 barattolo di sambal', W], ['1 cucchiaio di tahina', W], ['1 cucchiaio di pasta di curry', W], ['1 cucchiaio di miso', W], ['4 tortillas', W], ['10 fogli di carta di riso', W], ['1 foglio di alga nori', W]
  ]
}

describe.each(Object.entries(CASES) as Array<[IngredientLanguage, Case[]]>)('new categories (%s)', (language, cases) => {
  it.each(cases)('"%s" → %s', (input, expected) => {
    expect(getCategorizer(language).categorizeIngredient(input).category.id).toBe(expected)
  })
})

describe('items that keep their section', () => {
  it.each([
    ['en', '1 bunch fresh basil', 'PRODUCE'],
    ['en', '2 sprigs fresh thyme', 'PRODUCE'],
    ['en', '1 knob fresh turmeric', 'PRODUCE'],
    ['en', '2 tbsp fresh ginger', 'PRODUCE'],
    ['nl', '1 bos verse basilicum', 'PRODUCE'],
    ['de', '1 Bund frisches Basilikum', 'PRODUCE'],
    ['fr', '1 bouquet de basilic frais', 'PRODUCE'],
    ['es', '1 manojo de albahaca fresca', 'PRODUCE'],
    ['it', '1 mazzetto di basilico fresco', 'PRODUCE'],
    ['en', '1 cup breadcrumbs', 'GRAINS_PASTA'],
    ['en', '1 cup almonds', 'SNACKS_BEVERAGES'],
    ['en', '2 cups chicken stock', 'CANNED_JARRED'],
    ['en', '1 bottle water', 'SNACKS_BEVERAGES'],
    ['en', '1 loaf bread', 'BAKERY'],
    ['en', '2 wraps', 'BAKERY'],
    ['nl', '4 wraps', 'BAKERY'],
    ['de', '4 Wraps', 'BAKERY'],
    ['fr', '4 wraps', 'BAKERY'],
    ['en', '2 tbsp ketchup', 'PANTRY'],
    ['en', '2 tbsp dijon mustard', 'PANTRY'],
    ['en', '1 tbsp olive oil', 'PANTRY'],
    ['en', '1 tbsp rice vinegar', 'PANTRY'],
    ['en', '1 can chickpeas', 'CANNED_JARRED'],
    ['en', '1 cup dried lentils', 'GRAINS_PASTA']
  ] as Array<[IngredientLanguage, string, CategoryId]>)('%s: "%s" → %s', (language, text, expected) => {
    expect(getCategorizer(language).categorizeIngredient(text).category.id).toBe(expected)
  })
})

describe('dried and ground words', () => {
  const en = getCategorizer('en')
  const cat = (text: string) => en.categorizeIngredient(text).category.id

  it('sends dried herbs and ground spices to SPICES_HERBS but keeps the entry name', () => {
    expect(en.categorizeIngredient('2 tsp dried basil')).toMatchObject({ displayName: 'Basil', category: { id: S } })
    expect(cat('1 tsp dried sage')).toBe(S)
    expect(cat('1 tsp garlic powder')).toBe(S)
    expect(cat('1 tsp dried chili')).toBe(S)
    expect(cat('1 tsp ground ginger')).toBe(S)
  })

  it('does not turn dried mushrooms, fruit or legumes into spices', () => {
    expect(cat('3 dried porcini mushrooms')).toBe('PANTRY')
    expect(cat('1 cup dried mushrooms')).toBe('PANTRY')
    expect(cat('1/2 cup dried apricots')).toBe('PANTRY')
    expect(cat('1 cup dried lentils')).toBe('GRAINS_PASTA')
    expect(getCategorizer('nl').categorizeIngredient('100 g gedroogde paddenstoelen').category.id).toBe('PANTRY')
    expect(getCategorizer('fr').categorizeIngredient('100 g de champignons séchés').category.id).toBe('PANTRY')
    expect(getCategorizer('es').categorizeIngredient('100 g de setas deshidratadas').category.id).toBe('PANTRY')
  })

  it('"ground" without a keyword match is a spice; "dried" and "powder" stay in the pantry', () => {
    expect(cat('1 tsp ground something')).toBe(S)
    expect(cat('1 tbsp protein powder')).toBe('PANTRY')
    expect(cat('1 cup dried something')).toBe('PANTRY')
  })

  it('keeps ground meat in meat', () => {
    expect(cat('1 lb ground beef')).toBe('MEAT_SEAFOOD')
    expect(getCategorizer('es').categorizeIngredient('500 g de carne molida').category.id).toBe('MEAT_SEAFOOD')
  })

  it('italian "macinato" is not treated as a spice word (it also means minced meat)', () => {
    expect(getCategorizer('it').categorizeIngredient('300 g di macinato di maiale').category.id).toBe('MEAT_SEAFOOD')
  })

  it('accepts driedCategory in custom mappings and rejects unknown ids', () => {
    const custom = new IngredientCategorizer({
      mappings: [{ displayName: 'Thing', category: 'PRODUCE', keywords: ['thing'], driedCategory: 'BAKING' }]
    })
    expect(custom.categorizeIngredient('1 tsp dried thing').category.id).toBe('BAKING')
    expect(custom.categorizeIngredient('1 thing').category.id).toBe('PRODUCE')
    expect(() => new IngredientCategorizer({
      mappings: [{ displayName: 'Thing', category: 'PRODUCE', keywords: ['thing'], driedCategory: 'NOPE' as CategoryId }]
    })).toThrow(RangeError)
  })
})

describe('jars, cans and frozen words', () => {
  const en = getCategorizer('en')
  const cat = (text: string) => en.categorizeIngredient(text).category.id

  it('keeps jars of spices, spreads, baking and world foods in their own section', () => {
    expect(cat('1 jar cumin')).toBe(S)
    expect(cat('1 jar honey')).toBe(BR)
    expect(cat('1 jar strawberry jam')).toBe(BR)
    expect(cat('1 jar sambal')).toBe(W)
    expect(cat('1 can coconut milk')).toBe(W)
    expect(cat('1 jar vanilla extract')).toBe(B)
    expect(getCategorizer('nl').categorizeIngredient('1 potje komijn').category.id).toBe(S)
    expect(getCategorizer('de').categorizeIngredient('1 Glas Kreuzkümmel').category.id).toBe(S)
  })

  it('still moves the general pantry into the jars', () => {
    expect(cat('1 jar salsa')).toBe('CANNED_JARRED')
    expect(cat('1 jar mustard')).toBe('CANNED_JARRED')
    expect(cat('1 jar sauerkraut')).toBe('CANNED_JARRED')
  })

  it('gives frozen pastry dough the frozen section in every language', () => {
    expect(cat('1 sheet frozen puff pastry')).toBe('FROZEN')
    expect(cat('frozen pie crust')).toBe('FROZEN')
    expect(getCategorizer('nl').categorizeIngredient('1 vel diepvries bladerdeeg').category.id).toBe('FROZEN')
    expect(getCategorizer('de').categorizeIngredient('1 Packung TK-Blätterteig').category.id).toBe('FROZEN')
    expect(getCategorizer('fr').categorizeIngredient('1 pâte feuilletée surgelée').category.id).toBe('FROZEN')
    expect(getCategorizer('es').categorizeIngredient('1 lámina de hojaldre congelado').category.id).toBe('FROZEN')
    expect(getCategorizer('it').categorizeIngredient('1 rotolo di pasta sfoglia surgelata').category.id).toBe('FROZEN')
  })

  it('"fresh" blocks the frozen override', () => {
    expect(cat('1 sheet fresh puff pastry')).toBe(B)
  })
})

describe('sort order and tie-breaks', () => {
  const categories = Object.values(INGREDIENT_CATEGORIES)

  it('has unique sort orders with OTHER last and the store walk order', () => {
    const orders = categories.map(c => c.sortOrder)
    expect(new Set(orders).size).toBe(orders.length)
    expect(Math.max(...orders)).toBe(INGREDIENT_CATEGORIES.OTHER.sortOrder)
    const walk = getCategorizer('en').getAllCategories().map(c => c.id)
    expect(walk.slice(0, 4)).toEqual(['PRODUCE', 'MEAT_SEAFOOD', 'DAIRY_EGGS', 'PANTRY'])
    expect(walk[walk.length - 1]).toBe('OTHER')
    expect(walk).toHaveLength(14)
  })

  it('has a tie-break rank for every category, independent of sortOrder', () => {
    expect(Object.keys(TIE_BREAK_RANK).sort()).toEqual(Object.keys(INGREDIENT_CATEGORIES).sort())
    expect(TIE_BREAK_RANK.OTHER).toBe(Math.max(...Object.values(TIE_BREAK_RANK)))
    // The four new sections rank like the pantry they were split from.
    for (const id of ['SPICES_HERBS', 'BAKING', 'BREAKFAST_SPREADS', 'WORLD_FOODS'] as CategoryId[]) {
      expect(TIE_BREAK_RANK[id]).toBe(TIE_BREAK_RANK.PANTRY)
    }
    expect(DRY_GOODS_CATEGORIES).toContain('PANTRY')
  })

  it('the winning entry does not depend on the sortOrder numbers', () => {
    // Equal match strength: the lower tie-break rank (produce) wins, whatever the section numbers are.
    const tie = new IngredientCategorizer({
      mappings: [
        { displayName: 'Spice thing', category: 'SPICES_HERBS', keywords: ['gizmo'] },
        { displayName: 'Fresh thing', category: 'PRODUCE', keywords: ['gizmo'] },
        { displayName: 'Baking thing', category: 'BAKING', keywords: ['gizmo'] }
      ]
    })
    expect(tie.categorizeIngredient('1 gizmo').displayName).toBe('Fresh thing')
  })
})

describe('category ids match the frontend copy', () => {
  const file = join(__dirname, '../../../frontend/src/utils/categories.ts')
  const run = existsSync(file) ? it : it.skip

  run('lists every package category with the same name, emoji and sort order', () => {
    const source = readFileSync(file, 'utf8')
    const frontend = new Map<string, { name: string, emoji: string, sortOrder: number }>()
    for (const m of source.matchAll(/id:\s*'([A-Z_]+)',\s*name:\s*'([^']+)',\s*emoji:\s*'([^']+)',\s*sortOrder:\s*(\d+)/g)) {
      frontend.set(m[1], { name: m[2], emoji: m[3], sortOrder: Number(m[4]) })
    }
    for (const category of categories()) {
      expect(frontend.get(category.id)).toMatchObject({ name: category.name, emoji: category.emoji })
    }
    // Same order (the numbers differ because the frontend also has PERSONAL_CARE before OTHER).
    const byOrder = (items: Array<[string, number]>) => items.sort((a, b) => a[1] - b[1]).map(([id]) => id)
    expect(byOrder([...frontend].filter(([id]) => id !== 'PERSONAL_CARE').map(([id, c]) => [id, c.sortOrder])))
      .toEqual(byOrder(categories().map(c => [c.id, c.sortOrder])))
    // The frontend also has PERSONAL_CARE (for manually added items); the package never assigns it.
    const extra = [...frontend.keys()].filter(id => !(id in INGREDIENT_CATEGORIES))
    expect(extra).toEqual(['PERSONAL_CARE'])
  })

  function categories() { return Object.values(INGREDIENT_CATEGORIES) }
})
