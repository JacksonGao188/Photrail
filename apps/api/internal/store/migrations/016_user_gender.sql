-- 性别（男 / 女）：可留空，避免强制用户填写。
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS gender text NOT NULL DEFAULT '';

-- 只接受 '', 'male', 'female'，防止脏值写进库里（前端 / 接口也会再校验一次）。
ALTER TABLE users
    DROP CONSTRAINT IF EXISTS users_gender_check;
ALTER TABLE users
    ADD CONSTRAINT users_gender_check CHECK (gender IN ('', 'male', 'female'));
