-- Indexes supporting paged/filtered recipe listing (GET /api/recipes)
-- (an index on is_public used to be created here; is_public is gone since 20261219_06, so on a database that
-- never recorded this file the column does not exist and the whole run stopped. Nothing else needs it.)
CREATE INDEX IF NOT EXISTS idx_recipes_user_created ON recipes (user_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_recipes_household ON recipes (household_id);
