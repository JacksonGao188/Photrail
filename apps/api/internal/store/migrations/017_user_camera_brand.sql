-- 相机品牌水印：空字符串表示「无品牌」，是默认值，保证老用户与新用户的输出与新增能力之前完全一致。
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS camera_brand text NOT NULL DEFAULT '';

-- 只接受白名单里的品牌机器值（与 apps/api/internal/server 的 cameraBrands、
-- packages/shared 的 CAMERA_BRAND_OPTIONS 一一对应），防止脏值写进库里。
ALTER TABLE users
    DROP CONSTRAINT IF EXISTS users_camera_brand_check;
ALTER TABLE users
    ADD CONSTRAINT users_camera_brand_check CHECK (camera_brand IN ('', 'canon', 'nikon', 'sony', 'fujifilm', 'leica', 'dji'));
