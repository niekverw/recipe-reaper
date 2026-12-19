-- Share links for non-public recipes (mirrors createTables in src/models/database-pg.ts).
-- share_token: secret that lets anyone with the link view the recipe.
-- legacy_link_access: recipes that existed before this migration stay viewable by plain id link,
-- so links shared earlier keep working; new recipes default to false.
ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS share_token TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'recipes' AND column_name = 'legacy_link_access'
  ) THEN
    ALTER TABLE recipes ADD COLUMN legacy_link_access BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE recipes ALTER COLUMN legacy_link_access SET DEFAULT false;
  END IF;
END $$;
