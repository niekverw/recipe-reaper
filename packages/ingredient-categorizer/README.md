# ingredient-categorizer

Categorize free-text ingredient lines ("2 cups chopped tomato") into grocery store sections, with a normalized display name. Useful for organizing shopping lists.

- Built-in data for 6 languages: English, Dutch, German, French, Spanish and Italian (~450 ingredients each, see [Languages](#languages))
- Accent-insensitive ("creme fraiche" = "crème fraîche") and Unicode-aware word matching
- 14 grocery categories: Produce, Meat & Seafood, Dairy & Eggs, Pantry, Spices & Herbs, Baking, Breakfast & Spreads, World Foods, Canned & Jarred, Frozen, Bakery, Grains & Pasta, Snacks & Beverages, Other
- Exact, whole-word and partial matching with confidence scores
- Singular/plural handling, exclude keywords ("fresh tuna" vs "canned tuna")
- Custom mappings: replace or extend the built-in data
- Written in TypeScript, ESM + CommonJS, no side effects

Size: about 590 KB minified (~125 KB gzipped) when bundled, with all six languages and the `pluralize` dependency. English alone is about 58 KB (~15 KB gzipped); the bundle is not split per language yet, so the extra languages are always included.

## Requirements

Node.js >= 18. Works in browsers and bundlers. Ships ESM and CommonJS builds with type declarations.

## Installation

```bash
npm install ingredient-categorizer
```

## Usage

```typescript
import { categorizeIngredient } from 'ingredient-categorizer'

categorizeIngredient('2 cups chopped tomato')
// {
//   originalText: '2 cups chopped tomato',
//   displayName: 'Tomatoes',
//   category: { id: 'PRODUCE', name: 'Produce', emoji: '🥬', sortOrder: 1 },
//   confidence: 0.85
// }
```

CommonJS:

```js
const { categorizeIngredient } = require('ingredient-categorizer')
```

### Result shape

```typescript
interface CategorizedIngredient {
  originalText: string      // input, trimmed
  displayName: string       // normalized name, e.g. 'Tomatoes'
  category: IngredientCategory // { id, name, emoji, sortOrder } (frozen, shared object)
  confidence: number        // 0-1
}
```

Non-string input is treated as an empty string. Empty input returns `OTHER` with confidence 0.1.

### Confidence values

| Confidence | Meaning |
| --- | --- |
| 1.0 | Input exactly equals a keyword |
| 0.85 | A keyword appears as a whole word |
| 0.6 | A keyword appears inside the text (partial match) |
| 0.9 / 0.8 / 0.7 / 0.6 | Pattern heuristic with no keyword match, or a fresh ingredient re-categorized by a pattern: `frozen` 0.9, `canned`/`tinned`/`jar`/`jarred` 0.8, `ground`/`dried`/`powder` 0.7, `fresh` 0.6 |
| 0.1 | Fallback: category `OTHER` |

Pattern words also steer ambiguous matches: "canned tuna" ends up in Canned & Jarred, "frozen peas" in Frozen.

```typescript
categorizeIngredient('arborio')              // Rice, GRAINS_PASTA, 1.0
categorizeIngredient('frozen mystery meal')  // Mystery Meal, FROZEN, 0.9
categorizeIngredient('canned tuna')          // Canned Tuna, CANNED_JARRED, 1.0
categorizeIngredient('something unknown')    // Something Unknown, OTHER, 0.1
```

## Languages

Pick a language with the `language` option. English is the default.

| Code | Language |
| --- | --- |
| `en` | English (default) |
| `nl` | Dutch |
| `de` | German |
| `fr` | French |
| `es` | Spanish |
| `it` | Italian |

```typescript
import { IngredientCategorizer, getCategorizer } from 'ingredient-categorizer'

const nl = new IngredientCategorizer({ language: 'nl' })
nl.categorizeIngredient('800 g zwarte bonen in blik').category.id // 'CANNED_JARRED'
nl.categorizeIngredient('450 g diepvries paprikablokjes').category.id // 'FROZEN'
nl.categorizeIngredient('2 tl gemalen komijn').category.id // 'SPICES_HERBS'
nl.categorizeIngredient('20 g verse platte peterselie').category.id // 'PRODUCE'

new IngredientCategorizer({ language: 'fr' }).categorizeIngredient('200 g de crème fraîche') // Crème fraîche épaisse, DAIRY_EGGS
new IngredientCategorizer({ language: 'es' }).categorizeIngredient('500 g carne molida')     // MEAT_SEAFOOD
new IngredientCategorizer({ language: 'it' }).categorizeIngredient('300 g macinato di manzo') // MEAT_SEAFOOD
new IngredientCategorizer({ language: 'de' }).categorizeIngredient('250 g Tiefkühlerbsen')    // FROZEN

// Cached, shared instance per language. Never throws: missing or unsupported languages give English.
getCategorizer('nl').categorizeIngredient('200 g witte kaas')
getCategorizer(recipe.language) // 'nl', 'NL', 'nl-BE', null, 'xx' ...
```

- An unsupported `language` in the constructor throws a `RangeError` (`unsupported language "xx". Supported languages: en, nl, de, fr, es, it`). `getCategorizer()` is the lenient variant for data that may be missing or unknown, such as a recipe's language field.
- Each language has its own data and nothing is translated: a Dutch categorizer does not know "flour". The data also contains the common English and international names (brands, cuts, loanwords like "kale" or "spaghetti").
- `SUPPORTED_LANGUAGES`, the `IngredientLanguage` type, `isSupportedLanguage(x)` and `resolveLanguage(tag)` (`'nl-BE'` → `'nl'`, unknown → `null`) are exported. `getBuiltInMappings(language)` returns a language's frozen data.
- `language` combines with the other options: it selects the base data (and pattern words, see below); `mappings` replaces that base data, `extendMappings` adds to it.
- Singular/plural variants are only generated for English. The other languages list their forms explicitly.

**Accents.** Text and keywords are lowercased and folded before matching (`é` → `e`, `ü` → `u`, `ñ` → `n`, `œ` → `oe`, `æ` → `ae`, `ß` → `ss`, typographic apostrophes → `'`), so "creme fraiche", "crème fraîche" and "Crème Fraîche" are the same, also in English ("jalapeno" / "jalapeño"). Display names keep their accents. Umlaut transliterations such as `ae`/`oe`/`ue` are listed as separate keywords in the German data. Word boundaries are Unicode-aware, so keywords like "café", "maïs" or "jamón" match as whole words.

**Pattern words.** The words that say how an ingredient is sold or prepared (`canned`, `frozen`, `dried`/`ground`/`powder`, `fresh`) are defined per language: "in blik", "diepvries", "gemalen", "vers" (nl), "Dose", "Tiefkühl", "gemahlen", "frisch" (de), "en boîte", "surgelé", "moulu", "frais" (fr), "en lata", "congelado", "molido", "fresco" (es), "in scatola", "surgelato", "macinato", "fresco" (it). They have the same confidences as in English. Dutch and German also detect them inside compounds when the pattern word is at least 5 letters and starts or ends the word ("diepvriesgarnalen", "zongedroogde tomaten", "Tiefkühlerbsen"). "Fresh" words are never matched inside compounds ("Frischkäse" is not fresh produce).

**Minced meat.** "ground"/"gemalen"/"macinato"/"molido" only re-categorize produce ("ground ginger" → Spices & Herbs). Meat stays in Meat & Seafood: "ground beef", "carne macinata", "carne molida", "gehakt". Canned and frozen words still move meat and fish ("canned tuna", "diepvriesgarnalen").

**Short keywords.** Outside English, single-word keywords of four letters or fewer (three for Dutch and German) only match as whole words, so "chia" is not found in "cucchiaio".

**Limits.** Folding means a few distinct words share a spelling ("pâte" and "pâté"); the longer, more specific keyword wins. Ingredient lines are matched against one language at a time, so mixed-language lines only match if the other language's word is in that language's data.
## API

### `categorizeIngredient(text: string): CategorizedIngredient`

Uses the default instance with the built-in mappings.

### `ingredientCategorizer`

The default `IngredientCategorizer` instance (`new IngredientCategorizer()`, English).

### `getCategorizer(language?: string | null): IngredientCategorizer`

A cached instance per language (see [Languages](#languages)). `'nl'`, `'NL'` and `'nl-BE'` return the same Dutch instance; missing or unsupported values return the default English instance.

### `class IngredientCategorizer`

```typescript
new IngredientCategorizer(options?: {
  language?: IngredientLanguage         // 'en' (default), 'nl', 'de', 'fr', 'es', 'it'
  mappings?: IngredientMapping[]        // replace the built-in list
  extendMappings?: IngredientMapping[]  // add to (and override keywords of) the built-in list or `mappings`
})
```

Property: `language`. Methods: `categorizeIngredient(text)`, `getAllCategories()` (sorted by `sortOrder`), `getCategoryById(id: string)` (returns `null` for unknown ids).

Custom mappings are copied in the constructor. Mapping data is normalized lazily on the first `categorizeIngredient` call, so constructing an instance is cheap.

```typescript
interface IngredientMapping {
  displayName: string
  category: CategoryId
  keywords: string[]            // matched case-insensitively; plural/singular forms are generated
  excludeKeywords?: string[]    // if one of these words is present, this mapping is skipped
  weakKeywords?: string[]       // ambiguous keywords: whole words only, lose to an earlier match of another entry
  driedCategory?: CategoryId    // PRODUCE entries that also exist dried: category for "dried"/"powder" (default PANTRY)
  legume?: boolean              // GRAINS_PASTA legumes (lentils, chickpeas, beans): a can/jar word moves them to Canned & Jarred
}
```

**Priority.** Every match gets a score (match type, keyword length and number of words, position in the text, and category order). The highest score wins.

`extendMappings` override the base list (the built-in data, or `mappings` when given) keyword by keyword: if an extension has a keyword (compared case-insensitively, including the generated singular/plural forms), base entries no longer match through that keyword. So an extension wins for its keywords whatever its category:

```typescript
const c = new IngredientCategorizer({
  extendMappings: [{ displayName: 'Passata', category: 'CANNED_JARRED', keywords: ['tomato'] }]
})
c.categorizeIngredient('2 tomatoes').displayName      // 'Passata'
c.categorizeIngredient('cherry tomatoes').displayName // 'Tomatoes' (built-in, longer keyword)
```

Base entries with a longer, more specific keyword that also matches can still win, as shown. On an exactly equal score the earlier entry wins, with `extendMappings` entries placed before the base list. To remove a built-in entry entirely, use `mappings` (see `DEFAULT_INGREDIENT_MAPPINGS` below).

**Validation.** Custom mappings are validated in the constructor. An unknown `category` id throws a `RangeError` listing the valid ids; a malformed mapping (missing `displayName`, non-array `keywords`) throws a `TypeError`. Nothing silently falls back to `OTHER`.

The pattern heuristics (`frozen`, `canned`, `dried`, ...) are built in (per language) and also apply when you pass `mappings`.

### `DEFAULT_INGREDIENT_MAPPINGS`

The built-in English mappings as a deeply frozen, read-only array (`readonly IngredientMapping[]`); `getBuiltInMappings('nl')` returns another language's. Handy to build on:

```typescript
new IngredientCategorizer({
  mappings: [...DEFAULT_INGREDIENT_MAPPINGS.filter(m => m.displayName !== 'Tomatoes'), myTomatoes]
})
```

### `INGREDIENT_CATEGORIES` and `CategoryId`

`INGREDIENT_CATEGORIES` is a deeply frozen `Readonly<Record<CategoryId, IngredientCategory>>`.

```typescript
type CategoryId =
  | 'PRODUCE' | 'MEAT_SEAFOOD' | 'DAIRY_EGGS' | 'PANTRY' | 'SPICES_HERBS' | 'BAKING'
  | 'BREAKFAST_SPREADS' | 'WORLD_FOODS' | 'CANNED_JARRED' | 'FROZEN' | 'BAKERY'
  | 'GRAINS_PASTA' | 'SNACKS_BEVERAGES' | 'OTHER'
```

| Id | Name | Emoji | sortOrder |
| --- | --- | --- | --- |
| `PRODUCE` | Produce | 🥬 | 1 |
| `MEAT_SEAFOOD` | Meat & Seafood | 🥩 | 2 |
| `DAIRY_EGGS` | Dairy & Eggs | 🥛 | 3 |
| `PANTRY` | Pantry | 🥄 | 4 |
| `SPICES_HERBS` | Spices & Herbs | 🌿 | 5 |
| `BAKING` | Baking | 🧁 | 6 |
| `BREAKFAST_SPREADS` | Breakfast & Spreads | 🍯 | 7 |
| `WORLD_FOODS` | World Foods | 🌏 | 8 |
| `CANNED_JARRED` | Canned & Jarred | 🥫 | 9 |
| `FROZEN` | Frozen | 🧊 | 10 |
| `BAKERY` | Bakery | 🍞 | 11 |
| `GRAINS_PASTA` | Grains & Pasta | 🍝 | 12 |
| `SNACKS_BEVERAGES` | Snacks & Beverages | 🥤 | 13 |
| `OTHER` | Other | 📦 | 14 |

What goes where (same in every language):

- **Spices & Herbs**: dried herbs, ground and whole spices, spice mixes, salt, pepper, bouquet garni. Fresh herbs stay in Produce.
- **Baking**: flour, sugar, yeast, baking powder/soda, cocoa powder, vanilla and other extracts, chocolate chips and baking chocolate, gelatin, cornstarch, almond paste/marzipan, puff and shortcrust pastry dough, desiccated coconut, sprinkles.
- **Breakfast & Spreads**: jam, honey, peanut butter and other nut butters, chocolate spread (Nutella), hagelslag, syrups such as maple syrup and appelstroop, muesli, granola, breakfast cereal, oats.
- **World Foods**: soy sauce, ketjap, sambal, fish/oyster/hoisin sauce, miso, curry paste, coconut milk and cream, tortillas and taco shells, rice paper, nori and other seaweed, tahini.

Oils, vinegar, mustard, ketchup, general sauces and dried legumes stay in Pantry or Grains & Pasta; breadcrumbs, nuts, stock and water are unchanged; ordinary bread and wraps stay in Bakery.

`sortOrder` is the position in a typical store walk. It is not used to pick between matching entries (a separate fixed rank does that), so you can sort sections differently without changing results.

**Dried and ground words.** "ground" without a keyword match gives Spices & Herbs (not in Italian, where "macinato" also means minced meat). Fresh entries that also exist dried (herbs, ginger, garlic, onion, chilies) declare `driedCategory: 'SPICES_HERBS'`, so "dried basil" is a spice while "dried mushrooms" and "dried apricots" stay in Pantry.

**Jars, cans and frozen words.** A jar/can word only moves general Pantry entries to Canned & Jarred ("1 jar salsa"). A jar of jam, honey, sambal or cumin, and a can of coconut milk, stay in their own section. Frozen words move pastry dough (Baking) and Bakery items to Frozen.

Exported types: `CategoryId`, `CategorizedIngredient`, `IngredientCategory`, `IngredientMapping`, `IngredientCategorizerOptions`, `IngredientLanguage`.

## Other languages and stores

For a language that is not built in, or for store-specific products, use custom mappings (they work with every built-in language):

```typescript
import { IngredientCategorizer } from 'ingredient-categorizer'

// A language without built-in data, replacing the built-in list
const pt = new IngredientCategorizer({
  mappings: [
    { displayName: 'Tomates', category: 'PRODUCE', keywords: ['tomate', 'tomates'] },
    { displayName: 'Leite', category: 'DAIRY_EGGS', keywords: ['leite', 'leite integral'] }
  ]
})
pt.categorizeIngredient('2 tomates').category.id // 'PRODUCE'

// Dutch, plus a few extras
const mine = new IngredientCategorizer({
  language: 'nl',
  extendMappings: [
    { displayName: 'Stroopwafels', category: 'SNACKS_BEVERAGES', keywords: ['stroopwafel', 'stroopwafels'] }
  ]
})
```

## Contributing

Issues and pull requests are welcome at https://github.com/niekverw/Recipe-Reaper/issues. This package lives in `packages/ingredient-categorizer` of that repository.

```bash
npm install
npm run build      # tsup, writes dist/
npm test           # jest
npm run lint       # type-check src and tests
```

To add built-in ingredients, edit `src/data/ingredients.json` (English) or `src/data/locales/<language>.json` (`{ language, patterns, ingredients }`; keywords must be lowercase, list singular and plural forms explicitly, and no keyword may belong to two entries, also after accent folding):

```json
{
  "displayName": "New Ingredient",
  "category": "PRODUCE",
  "keywords": ["keyword1", "keyword2"],
  "excludeKeywords": ["optional", "exclude", "words"]
}
```

then run `npm test` to check data integrity.

## License

MIT
