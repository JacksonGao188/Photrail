ALTER TABLE users
    ADD COLUMN IF NOT EXISTS follow_lists_public boolean NOT NULL DEFAULT false;
