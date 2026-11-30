-- 019: 相机品牌白名单追加 apple（iPhone 样张）。
-- EXIF 识别链路（media.CameraBrandKey）本来就能识别 Apple/iPhone（Model 兜底 iphone / iPhone 15 Pro），
-- 但用户级 camera_brand 的 CHECK 约束与前后端白名单此前都不含 apple，
-- 带品牌 EXIF 的 iPhone 照片即使识别出 apple 也无法参与品牌水印渲染。
-- 沿用 017/018 的模式：先删旧约束再追加新约束，已存脏值不受影响（新值写入时才被约束拦截）。
ALTER TABLE users
    DROP CONSTRAINT IF EXISTS users_camera_brand_check;
ALTER TABLE users
    ADD CONSTRAINT users_camera_brand_check CHECK (camera_brand IN ('', 'canon', 'nikon', 'sony', 'fujifilm', 'leica', 'dji', 'apple'));
