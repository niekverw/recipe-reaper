-- Public @usernames. The server also does this at startup (createTables + ensureUsernames),
-- so running this file by hand is optional; it is safe to repeat.
ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (lower(username));
CREATE INDEX IF NOT EXISTS idx_users_username_prefix ON users (lower(username) text_pattern_ops);

-- Backfill: plain unique handles for users that have none (the server startup assigns
-- themed ones like grim-garlic-13 instead if it runs first). Users can change theirs anytime.
UPDATE users SET username = 'user-' || substr(md5(id), 1, 12) WHERE username IS NULL;

ALTER TABLE users ALTER COLUMN username SET NOT NULL;
