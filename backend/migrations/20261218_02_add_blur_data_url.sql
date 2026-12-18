-- Persisted tiny base64 JPEG placeholder for recipe images (see scripts/backfill-blur.ts)
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS blur_data_url text;
