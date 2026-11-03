ALTER TABLE post_media
    ADD COLUMN IF NOT EXISTS live_video_url text NOT NULL DEFAULT '';
