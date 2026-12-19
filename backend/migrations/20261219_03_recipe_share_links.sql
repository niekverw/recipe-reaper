-- Share links for non-public recipes (mirrors createTables in src/models/database-pg.ts):
-- a secret that lets anyone with the link view the recipe.
ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS share_token TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '');
