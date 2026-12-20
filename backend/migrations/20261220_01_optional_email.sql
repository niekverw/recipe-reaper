-- Optional email: accounts can be created with just a username + password.
-- The server also does this at startup (createTables), so running this file by hand is
-- optional; it is safe to repeat. UNIQUE on email still allows many NULLs.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
