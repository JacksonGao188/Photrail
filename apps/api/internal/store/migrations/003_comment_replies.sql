ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES comments(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS comments_parent_idx ON comments (parent_id);
