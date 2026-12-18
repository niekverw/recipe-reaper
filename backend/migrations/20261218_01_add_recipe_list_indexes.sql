-- Indexes supporting paged/filtered recipe listing (GET /api/recipes)
CREATE INDEX IF NOT EXISTS idx_recipes_public_created ON recipes (is_public, created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_recipes_user_created ON recipes (user_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_recipes_household ON recipes (household_id);
