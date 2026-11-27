-- 相机品牌品牌位（品牌角标）的显示样式：
--   logo      = 只画品牌 logo 图标（默认值，logo 比文字更克制，也最像相机原厂水印）
--   logo-text = logo 图标 + 品牌名文字（图标在前、文字在后）
--   text      = 只写品牌名文字（新增该能力之前的旧形态，保留给喜欢纯文字的用法）
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS camera_brand_mark text NOT NULL DEFAULT 'logo';

-- 只接受白名单里的样式机器值（与 apps/api/internal/server 的 cameraBrandMarks、
-- packages/shared 的 CAMERA_BRAND_MARK_OPTIONS 一一对应），防止脏值写进库里。
ALTER TABLE users
    DROP CONSTRAINT IF EXISTS users_camera_brand_mark_check;
ALTER TABLE users
    ADD CONSTRAINT users_camera_brand_mark_check CHECK (camera_brand_mark IN ('logo', 'logo-text', 'text'));
