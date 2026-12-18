# Recipe App Backend

Node.js/Express API for recipe management, URL scraping, AI recipe parsing (Google Gemini), ingredient categorization, households and shopping lists. See [ARCHITECTURE.md](./ARCHITECTURE.md) for code layout and layering.

## Setup

```bash
npm install                       # from the repo root (npm workspaces) or here
cp ../.env.example ../.env        # the backend loads the root .env
```

Set at least `GEMINI_API_KEY`, `SESSION_SECRET` and the `DB_*` settings. All variables, with comments, are listed in the root [`.env.example`](../.env.example).

Create the database and tables, then apply migrations:

```bash
sudo ./setup-postgres.sh          # or: npm run init-postgres
npm run migrate
```

### Python scraper

Recipe URL scraping uses the Python [`recipe-scrapers`](https://github.com/hhursev/recipe-scrapers) library, called from Node via `child_process.spawn()` (`scraper.py`).

```bash
python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt
```
The scraper looks for the interpreter at `SCRAPER_PYTHON` (if set), then `<repo>/.venv/bin/python`, then `backend/venv/bin/python`, then `python3`. To set up the venv from the repo root: `python3 -m venv backend/venv && backend/venv/bin/pip install -r backend/requirements.txt`.

Try it: `python scraper.py "https://cooking.nytimes.com/recipes/1027165-eggplant-chickpea-and-tomato-curry"` (prints JSON).
Update it: `pip install --upgrade recipe-scrapers`; check the changelog first on major version bumps.

## Scripts

```bash
npm run dev            # nodemon dev server (port 3001, PORT to override)
npm run build          # TypeScript compilation
npm start              # run dist/ (start:prod sets NODE_ENV=production)
npm run serve          # build ingredient package + frontend + backend, then start in production
npm test               # Jest (test:watch, test:coverage also available)
npm run migrate        # apply pending migrations
```

## Database migrations

SQL files in `migrations/` are applied in lexical order by a small runner that tracks them in `schema_migrations`.
New migrations should be named `YYYYMMDD_NN_description.sql` and be idempotent (`IF NOT EXISTS`). Each file runs in a
transaction, so avoid `CREATE INDEX CONCURRENTLY`.

```bash
npm run migrate:dry       # list pending migrations
npm run migrate:baseline  # ONCE on an existing DB: mark legacy files as applied without running them
npm run migrate           # apply pending migrations
npm run backfill:blur     # fill recipes.blur_data_url for existing uploaded images (--dry-run supported)
```

`--baseline` only marks legacy, undated files (no `YYYYMMDD_` prefix) as applied and prints which were baselined and
which were skipped; dated migrations are never baselined and always run. It is safe to run once on existing DBs, then
run `npm run migrate`.

Use `NODE_ENV=test` to target the test database (`recipeapp_test`).

## API overview

Routes are defined in `src/routes/`. Most endpoints require a session unless `ALLOW_PUBLIC_API=true`.

- Auth: `POST /api/auth/register|login|logout`, `GET /api/auth/profile|status`, `GET /api/auth/google` (+ `/callback`), `PATCH /api/auth/translation-preference`
- Recipes: `GET|POST /api/recipes`, `GET|PUT|DELETE /api/recipes/:id`, `POST /api/recipes/:id/copy|enhance`, `GET /api/recipes/tags|check-name`
- Recipe import: `POST /api/recipes/scrape`, `parse-text-gemini`, `parse-image`, `upload-image`; `DELETE /api/recipes/delete-image/:filename`
- Ingredients: `POST /api/ingredients/parse|scale|parse-text`
- Households: `POST /api/households`, `/join`, `/leave`, `/regenerate-invite`; `GET /api/households/current`
- Shopping list: `GET|POST|DELETE /api/shopping-list`, `PUT|DELETE /api/shopping-list/:id`, `DELETE /api/shopping-list/completed`
- Health: `GET /health`

## Ingredient categorizer

Shopping-list categorization comes from the `packages/ingredient-categorizer` workspace package (keyword matching against `src/data/ingredients.json`, grouped into grocery sections such as PRODUCE, DAIRY_EGGS, MEAT_SEAFOOD, GRAINS_PASTA, PANTRY, SNACKS_BEVERAGES). To add an ingredient, add an entry with `displayName`, `category`, `keywords` and optional `excludeKeywords`, then run that package's tests. See its own README.

## Testing

`npm test` runs Jest with supertest. Run API/integration tests with `NODE_ENV=test` against the `recipeapp_test` database; external services (Gemini, scraper) are mocked.

## Deployment

`npm run serve` builds everything and serves the API plus `frontend/dist` from one port (3001). Set `NODE_ENV=production`, `FRONTEND_URL`, `SESSION_SECRET` and `ALLOW_PUBLIC_API`, and put a reverse proxy (nginx, Cloudflare tunnel via `npm run serve:tunnel`) in front for HTTPS, which PWA installation requires.

Blocked IPs can be pushed to Cloudflare with `npx ts-node src/scripts/syncCloudflareBlockedIPs.ts` (needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID`).
