<div align="center">
  <img src="frontend/public/icon-white.svg" alt="" width="80" height="80" />

# Recipe Reaper

*The reaper of recipes, not souls... usually.*

[recipereaper.app](https://recipereaper.app) · MIT licensed

<img width="72%" alt="Recipe list" src="docs/screenshot.jpg" />
<img width="22%" alt="Recipe on mobile" src="docs/screenshot-mobile.jpg" />

</div>

I built this because the recipe apps I tried had too many features, took too many clicks to add a recipe, and were bad at reading recipes from the web. This one tries to do the basics well. Contributions welcome.

## What it does

- Import a recipe from a URL, pasted text or a photo. URLs go through [recipe-scrapers](https://github.com/hhursev/recipe-scrapers) first, Gemini cleans it up (and can translate it).
- Share a page to the app from your phone (it's a PWA), or use the bookmarklet / [Chrome extension](chrome-extension/).
- Chef's notes: tips and substitutions generated per recipe.
- Households: share recipes and a shopping list with the people you live with.
- Shopping list grouped by store section, merges duplicate ingredients, works offline.
- Recipes are private (you + your household) or public. Public recipes can be copied into your own collection.

## Running it

You need Node 20.19+, PostgreSQL, Python 3.12+ and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
# HEIC photo support on Debian/Ubuntu
sudo apt install libheif-dev libde265-dev libx265-dev

npm install                       # installs backend, frontend and packages/ (workspaces)

cd backend
python3 -m venv venv && venv/bin/pip install -r requirements.txt
sudo ./setup-postgres.sh          # creates the recipeapp db/user and tables
npm run migrate
cd ..

cp .env.example .env              # set GEMINI_API_KEY and SESSION_SECRET
```

Development (two terminals):

```bash
npm run dev:backend               # API on :3001
npm run dev:frontend              # app on :5173
```

Production, built and served from one port (3001):

```bash
npm run serve
```

Put it behind HTTPS (nginx, Cloudflare tunnel, ...) if you want the PWA install and share target to work.

### Config

Everything lives in the root `.env`; see `.env.example` for the full list. The ones you'll probably touch:

| Variable | Notes |
|---|---|
| `GEMINI_API_KEY` | Required |
| `SESSION_SECRET` | Set this in production |
| `DB_*` | Defaults match `setup-postgres.sh` |
| `FRONTEND_URL` | Allowed CORS origin(s), comma-separated |
| `ALLOW_PUBLIC_API` | `true` lets logged-out visitors browse public recipes |
| `GOOGLE_CLIENT_ID` / `_SECRET` | Optional, for Google login |
| `RESEND_API_KEY` | Optional, for password reset emails (otherwise the link is logged) |

## Tests

```bash
cd backend && npm test            # Jest, uses the recipeapp_test database
cd frontend && npm test           # Vitest
cd frontend && npm run test:e2e   # Playwright
```

## Layout

```
backend/    Express + TypeScript API, scraper.py, SQL migrations
frontend/   React 19 + Vite + Tailwind PWA
packages/   ingredient-categorizer (shopping list sections)
chrome-extension/
```

More detail in `DOCUMENTATION/` and `backend/ARCHITECTURE.md`.
