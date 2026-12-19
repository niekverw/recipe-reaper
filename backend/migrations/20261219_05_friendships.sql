-- Household friendships and the per-household friend link code. The server also does this at startup
-- (createTables), so running this file by hand is optional; it is safe to repeat.
-- friend_code is separate from invite_code (invite_code joins a household, friend_code only befriends).
ALTER TABLE households
  ADD COLUMN IF NOT EXISTS friend_code TEXT DEFAULT substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
UPDATE households SET friend_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20) WHERE friend_code IS NULL;
ALTER TABLE households ALTER COLUMN friend_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_households_friend_code ON households (friend_code);

CREATE TABLE IF NOT EXISTS household_friendships (
  id TEXT PRIMARY KEY,
  household_a TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  household_b TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  requested_by_household TEXT NOT NULL,
  requested_by_user TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ,
  CHECK (household_a COLLATE "C" < household_b COLLATE "C"),
  CHECK (requested_by_household IN (household_a, household_b)),
  UNIQUE (household_a, household_b)
);
CREATE INDEX IF NOT EXISTS idx_household_friendships_a ON household_friendships (household_a);
CREATE INDEX IF NOT EXISTS idx_household_friendships_b ON household_friendships (household_b);
