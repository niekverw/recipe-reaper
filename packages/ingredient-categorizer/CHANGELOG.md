# Changelog

## 0.1.0

Initial release.

- `categorizeIngredient(text)` and the default `ingredientCategorizer` instance.
- `IngredientCategorizer` class with `mappings` (replace the built-in data) and `extendMappings` (add entries; their keywords override the same keywords in the base list) options.
- `DEFAULT_INGREDIENT_MAPPINGS`: ~380 built-in English ingredients with 1500+ keywords.
- `INGREDIENT_CATEGORIES` (frozen), `CategoryId` type, `getAllCategories()` and `getCategoryById()`.
- ESM and CommonJS builds with TypeScript declarations.
