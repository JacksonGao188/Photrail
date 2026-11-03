ALTER TABLE post_media
    ADD COLUMN IF NOT EXISTS thumb_url text NOT NULL DEFAULT '';
