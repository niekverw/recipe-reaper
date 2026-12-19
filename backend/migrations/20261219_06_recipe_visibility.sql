-- Recipe visibility ('household' | 'friends' | 'public') replaces recipes.is_public, and deleting a recipe no
-- longer fails when it is on a shopping list. The server also does this at startup (createTables), so running
-- this file by hand is optional. Safe to repeat: the conversion only touches rows whose visibility is still NULL
-- and only while is_public exists; is_public is dropped last, in the same transaction as the conversion.
-- Take a backup first: dropping is_public cannot be undone.

DO $$
BEGIN
  ALTER TABLE recipes ADD COLUMN IF NOT EXISTS visibility TEXT;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'recipes' AND column_name = 'is_public') THEN
    UPDATE recipes SET visibility = CASE WHEN is_public IS TRUE THEN 'public' ELSE 'household' END
      WHERE visibility IS NULL;
  END IF;
  ALTER TABLE recipes ALTER COLUMN visibility SET DEFAULT 'friends';
  ALTER TABLE recipes ALTER COLUMN visibility SET NOT NULL;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'recipes'::regclass AND conname = 'recipes_visibility_check') THEN
    ALTER TABLE recipes ADD CONSTRAINT recipes_visibility_check
      CHECK (visibility IN ('household', 'friends', 'public'));
  END IF;
  DROP INDEX IF EXISTS idx_recipes_is_public;
  DROP INDEX IF EXISTS idx_recipes_public_created;
  ALTER TABLE recipes DROP COLUMN IF EXISTS is_public;
END $$;

CREATE INDEX IF NOT EXISTS idx_recipes_visibility_created ON recipes (visibility, created_at DESC, id);

DO $$
DECLARE fk RECORD;
BEGIN
  SELECT c.conname, c.confdeltype INTO fk
  FROM pg_constraint c
  WHERE c.conrelid = 'shopping_lists'::regclass
    AND c.contype = 'f'
    AND c.confrelid = 'recipes'::regclass
    AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
                          WHERE attrelid = 'shopping_lists'::regclass AND attname = 'recipe_id')];
  IF fk.conname IS NULL THEN
    ALTER TABLE shopping_lists ADD CONSTRAINT shopping_lists_recipe_id_fkey
      FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE SET NULL;
  ELSIF fk.confdeltype <> 'n' THEN
    EXECUTE format('ALTER TABLE shopping_lists DROP CONSTRAINT %I', fk.conname);
    ALTER TABLE shopping_lists ADD CONSTRAINT shopping_lists_recipe_id_fkey
      FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE SET NULL;
  END IF;
END $$;
