# Backend Architecture

Express + TypeScript API backed by PostgreSQL. Code lives in `backend/src`.

## Layers

```
routes/ -> controllers/ -> services/ -> models/ -> PostgreSQL (models/database-pg.ts)
                       \-> utils/ (pure helpers)
```

| Layer | Location | Responsibility |
|-------|----------|----------------|
| Routes | `routes/` | Map URLs to controllers, attach auth/rate-limit middleware (`auth`, `recipes`, `households`, `ingredients`, `shoppingList`). |
| Controllers | `controllers/` | HTTP only: read the request, validate input, call services/models, shape the response. No business logic or SQL. |
| Services | `services/` | Business logic and external integrations. Exported as singletons (`export const fooService = new FooService()`) so tests can mock them. |
| Models | `models/` | SQL and row-to-object mapping (`recipeModel`, `userModel`, `householdModel`). `database-pg.ts` owns the connection pool and transactions. |
| Utils | `utils/` | Pure, side-effect-free helpers; no dependencies on other layers. |
| Middleware | `middleware/` | `auth.ts` (session auth), `errorHandler.ts` (central error responses), `ipBlocker.ts` (blocked IPs). |
| Config | `config/` | `passport.ts` (local + Google strategies), `languages.ts`, `prompts.ts` (AI prompts). |

Dependency direction is one-way: controllers may use services, models, utils and middleware; services may use other services, models, utils and external APIs; models use only the database layer and `types/`.

## Services

- `authService` - registration/login validation, password handling.
- `authorizationService` - can a user view/edit a recipe or shopping item (owner, household, public).
- `scraperService` - spawns `scraper.py` (Python `recipe-scrapers`) and parses its JSON output.
- `geminiClient` / `geminiService` - shared Google Gemini client (`@google/genai`); recipe parsing from text and images, translation.
- `recipeEnhancementService` - AI recipe improvement.
- `imageService` - upload handling, HEIC conversion, resizing (Sharp), UUID filenames, blur placeholders.
- `shoppingListService` - combining and categorizing shopping list items.
- `cloudflareService` - pushes blocked IPs to Cloudflare (used by `src/scripts/syncCloudflareBlockedIPs.ts`).

## Utils

- `ingredientParser` - natural-language ingredient strings to structured data, scaling.
- `ingredientCategoryParser` - grocery-section categorization via the `packages/ingredient-categorizer` workspace package.
- `recipeHelpers`, `tagHelper`, `languageHelper` - normalization of recipe fields, tags and language codes.

## Request flows

Create recipe: `POST /api/recipes` -> auth middleware -> `recipeController` (validate, check language) -> `recipeModel.create` (parse and categorize ingredients, insert) -> JSON response.

Scrape recipe: `POST /api/recipes/scrape` -> `recipeController` (validate URL) -> `scraperService` (Python subprocess) -> `geminiService` (clean up, translate) -> `imageService` (download, optimize, blur placeholder) -> normalized recipe returned to the client for review.

## Errors

Controllers and services throw; `middleware/errorHandler.ts` converts errors into JSON responses.

## Testing

Jest tests in `src/__tests__/`. Service and util tests mock their dependencies; API tests use supertest against the app with external APIs mocked and need the test database (`NODE_ENV=test`).

## Adding code

- New business rule or external integration: a service. Reusable pure logic: a util. HTTP-specific code stays in controllers.
- Migrations live in `backend/migrations/` (see the README).
