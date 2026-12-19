-- Index for "Save to my recipes": finding existing copies of a recipe by copied_from. No data changes.
-- The server also does this at startup (createTables), so running this file by hand is optional; safe to repeat.
CREATE INDEX IF NOT EXISTS idx_recipes_copied_from ON recipes (copied_from);
