# Changelog

## 0.2.0

- Multi-language support: Dutch (`nl`), German (`de`), French (`fr`), Spanish (`es`) and Italian (`it`) next to English. Select with `new IngredientCategorizer({ language })`; `language` combines with `mappings` and `extendMappings`. An unsupported language throws a `RangeError`.
- New exports: `getCategorizer(language)` (cached instance per language, English fallback), `getBuiltInMappings(language)`, `SUPPORTED_LANGUAGES`, `IngredientLanguage`, `isSupportedLanguage`, `resolveLanguage`.
- Per-language pattern words (canned/frozen/dried/ground/fresh); Dutch and German also detect them inside compound words ("diepvriesgarnalen", "Tiefkühlerbsen").
- Accent-insensitive matching (diacritics, `œ`, `æ`, `ß`, typographic apostrophes folded on text and keywords) and Unicode-aware whole-word boundaries (keywords such as "café", "maïs", "jamón" now match as words). Display names keep their accents.
- Fix: minced meat is no longer re-categorized by "ground" words. "ground beef", "carne macinata", "carne molida", "viande hachée" stay in Meat & Seafood; "ground cumin" and "dried basil" are Spices & Herbs (see the new categories below).
- Fix: pattern words followed by punctuation ("2 cans, drained", "frozen, thawed peas") are now recognized, and leftover punctuation is cleaned from the display name.
- Fix: outside English, short keywords (4 letters or fewer; 3 for nl/de) no longer match inside unrelated words.
- English data: about 75 new entries (ham, lamb, turkey, duck, sausage, hot dogs, crab, lobster, mussels, anchovies, sardines, split peas, tomato puree, tamarind, molasses, lemongrass, okra, ...), fixing lines like "sausage" matching "sage" and "tomato puree" matching fresh tomatoes.
- **New categories** `SPICES_HERBS`, `BAKING`, `BREAKFAST_SPREADS` and `WORLD_FOODS` (14 categories in total, in all languages). **Existing items move**: most former Pantry entries and some Grains & Pasta, Snacks & Beverages, Canned & Jarred, Dairy and Bakery entries now return a new category (salt, pepper and dried herbs/spices → Spices & Herbs; flour, sugar, yeast, baking powder, chocolate chips, puff pastry → Baking; honey, jam, peanut butter, oats, muesli → Breakfast & Spreads; soy sauce, tahini, coconut milk, tortillas, rice paper → World Foods). Consumers that map category ids to sections, colours or translations need entries for the new ids; stored older ids stay valid.
- `sortOrder` values changed (the new sections sit between Pantry and Canned & Jarred; OTHER is now 14). Ties between matching entries use a separate fixed rank, so the order of sections no longer affects which entry wins. One known side effect: flour entries now outrank pasta in a tie ("pasta flour" is Flour).
- New optional mapping field `driedCategory` and a `SPICES_HERBS` pattern group ("ground" words). "dried basil" is now a spice, "dried mushrooms" stays Pantry; "ground" without a keyword match is a spice (not in Italian).
- Jar/can words only move general Pantry entries to Canned & Jarred; jam, honey, sambal and spice jars keep their section. Frozen words now also apply to Baking dough ("frozen puff pastry" is Frozen).
- English data: new entries for Nutella, hagelslag, muesli, curry paste, baking chocolate, almond paste, vanilla sugar, mixed herbs, bouquet garni, dried chilies, wasabi, dashi, chili paste, wraps and fresh turmeric; fixes for "sprigs thyme", "bicarbonate of soda", "chilli powder", gochugaru and kombu. The other languages got the equivalent entries; Dutch/German/French "wraps" are now their own Bakery entry.
- Legume entries (lentils, chickpeas, dried beans) have `legume: true`: a can/jar word moves them to Canned & Jarred. Plain dark chocolate is Snacks in every language, Dutch raisins are Snacks like English; `steak`, `red/green pepper`, `pepperoni`, `butter beans`, `peppercorns`, `squid ink pasta` fixed in English.
- Bundle size grows to ~590 KB minified (~125 KB gzipped) because all languages are included.


## 0.1.0

Initial release.

- `categorizeIngredient(text)` and the default `ingredientCategorizer` instance.
- `IngredientCategorizer` class with `mappings` (replace the built-in data) and `extendMappings` (add entries; their keywords override the same keywords in the base list) options.
- `DEFAULT_INGREDIENT_MAPPINGS`: ~380 built-in English ingredients with 1500+ keywords.
- `INGREDIENT_CATEGORIES` (frozen), `CategoryId` type, `getAllCategories()` and `getCategoryById()`.
- ESM and CommonJS builds with TypeScript declarations.
