-- One optional photo per comment. Adds recipe_comments.image_id (file name without extension, kept outside the public uploads folder)
-- and lets the text be empty when there is a photo. Existing rows stay valid.
-- The server also does this at startup (createTables, which has its own copy of these statements and does not read this file), so running this file by hand is optional; safe to repeat.
BEGIN;
ALTER TABLE recipe_comments ADD COLUMN IF NOT EXISTS image_id TEXT;
ALTER TABLE recipe_comments DROP CONSTRAINT IF EXISTS recipe_comments_body_check;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'recipe_comments_content_check' AND conrelid = 'recipe_comments'::regclass) THEN
    ALTER TABLE recipe_comments ADD CONSTRAINT recipe_comments_content_check
      CHECK (char_length(body) <= 1000 AND (char_length(body) >= 1 OR image_id IS NOT NULL));
  END IF;
END $$;
COMMIT;
