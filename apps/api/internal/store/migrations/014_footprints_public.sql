ALTER TABLE users
    ADD COLUMN IF NOT EXISTS footprints_public boolean NOT NULL DEFAULT false;

-- 足迹地图只读取带坐标的动态，用部分索引避免扫描没有定位的内容。
CREATE INDEX IF NOT EXISTS posts_user_located_idx
    ON posts (user_id, created_at DESC)
    WHERE lat IS NOT NULL AND lng IS NOT NULL;
