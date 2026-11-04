-- 每个用户自己的 AI 服务配置。平台不提供 API Key，密钥以 AES-GCM 加密后
-- 存储，解密所需的服务端密钥来自 JWT_SECRET，数据库泄露也无法直接还原明文。
CREATE TABLE IF NOT EXISTS ai_user_settings (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    provider text NOT NULL CHECK (provider IN ('deepseek', 'anthropic', 'compatible')),
    base_url text NOT NULL DEFAULT '',
    model text NOT NULL,
    api_key_cipher text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
