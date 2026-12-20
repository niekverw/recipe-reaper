# ingredient-categorizer

Categorize free-text ingredient lines ("2 cups chopped tomato") into grocery store sections, with a normalized display name. Useful for organizing shopping lists.

- ~380 built-in ingredients with 1500+ keywords (English only, see [Other languages and stores](#other-languages-and-stores))
- 10 grocery categories: Produce, Meat & Seafood, Dairy & Eggs, Pantry, Canned & Jarred, Frozen, Bakery, Grains & Pasta, Snacks & Beverages, Other
- Exact, whole-word and partial matching with confidence scores
- Singular/plural handling, exclude keywords ("fresh tuna" vs "canned tuna")
- Custom mappings: replace or extend the built-in data
- Written in TypeScript, ESM + CommonJS, no side effects

Size: about 58 KB minified (~15 KB gzipped) when bundled, including the `pluralize` dependency.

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

## API

### `categorizeIngredient(text: string): CategorizedIngredient`

Uses the default instance with the built-in mappings.

### `ingredientCategorizer`

The default `IngredientCategorizer` instance (`new IngredientCategorizer()`).

### `class IngredientCategorizer`

```typescript
new IngredientCategorizer(options?: {
  mappings?: IngredientMapping[]        // replace the built-in list
  extendMappings?: IngredientMapping[]  // add to (and override keywords of) the built-in list or `mappings`
})
```

Methods: `categorizeIngredient(text)`, `getAllCategories()` (sorted by `sortOrder`), `getCategoryById(id: string)` (returns `null` for unknown ids).

Custom mappings are copied in the constructor. Mapping data is normalized lazily on the first `categorizeIngredient` call, so constructing an instance is cheap.

```typescript
interface IngredientMapping {
  displayName: string
  category: CategoryId
  keywords: string[]            // matched case-insensitively; plural/singular forms are generated
  excludeKeywords?: string[]    // if one of these words is present, this mapping is skipped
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

The pattern heuristics (`frozen`, `canned`, `dried`, ...) are built in and also apply when you pass `mappings`.

### `DEFAULT_INGREDIENT_MAPPINGS`

The built-in mappings as a deeply frozen, read-only array (`readonly IngredientMapping[]`). Handy to build on:

```typescript
new IngredientCategorizer({
  mappings: [...DEFAULT_INGREDIENT_MAPPINGS.filter(m => m.displayName !== 'Tomatoes'), myTomatoes]
})
```

### `INGREDIENT_CATEGORIES` and `CategoryId`

`INGREDIENT_CATEGORIES` is a deeply frozen `Readonly<Record<CategoryId, IngredientCategory>>`.

```typescript
type CategoryId =
  | 'PRODUCE' | 'MEAT_SEAFOOD' | 'DAIRY_EGGS' | 'PANTRY' | 'CANNED_JARRED'
  | 'FROZEN' | 'BAKERY' | 'GRAINS_PASTA' | 'SNACKS_BEVERAGES' | 'OTHER'
```

| Id | Name | Emoji | sortOrder |
| --- | --- | --- | --- |
| `PRODUCE` | Produce | 🥬 | 1 |
| `MEAT_SEAFOOD` | Meat & Seafood | 🥩 | 2 |
| `DAIRY_EGGS` | Dairy & Eggs | 🥛 | 3 |
| `PANTRY` | Pantry | 🥄 | 4 |
| `CANNED_JARRED` | Canned & Jarred | 🥫 | 5 |
| `FROZEN` | Frozen | 🧊 | 6 |
| `BAKERY` | Bakery | 🍞 | 7 |
| `GRAINS_PASTA` | Grains & Pasta | 🍝 | 8 |
| `SNACKS_BEVERAGES` | Snacks & Beverages | 🥤 | 9 |
| `OTHER` | Other | 📦 | 10 |

Exported types: `CategoryId`, `CategorizedIngredient`, `IngredientCategory`, `IngredientMapping`, `IngredientCategorizerOptions`.

## Other languages and stores

The built-in data is English only. Use custom mappings for other languages, or to add store-specific products.

```typescript
import { IngredientCategorizer } from 'ingredient-categorizer'

// Dutch, replacing the built-in data
const nl = new IngredientCategorizer({
  mappings: [
    { displayName: 'Tomaten', category: 'PRODUCE', keywords: ['tomaat', 'tomaten'] },
    { displayName: 'Melk', category: 'DAIRY_EGGS', keywords: ['melk', 'halfvolle melk'] },
    { displayName: 'Stroopwafels', category: 'SNACKS_BEVERAGES', keywords: ['stroopwafel'] }
  ]
})
nl.categorizeIngredient('2 tomaten').category.id // 'PRODUCE'

// English, plus a few extras
const mine = new IngredientCategorizer({
  extendMappings: [
    { displayName: 'Dragon Fruit', category: 'PRODUCE', keywords: ['dragon fruit', 'pitaya'] }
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

To add built-in ingredients, edit `src/data/ingredients.json`:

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
