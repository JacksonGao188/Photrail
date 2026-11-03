-- 私信模块：会话、成员与消息。
-- direct_key 只在单聊时写入（两个用户 UUID 排序后拼接），用于保证同一对用户只有一条会话。
CREATE TABLE IF NOT EXISTS conversations (
    id uuid PRIMARY KEY,
    kind text NOT NULL DEFAULT 'direct' CHECK (kind IN ('direct', 'group')),
    title text NOT NULL DEFAULT '',
    direct_key text UNIQUE,
    created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_updated_idx ON conversations (updated_at DESC);

CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at timestamptz NOT NULL DEFAULT now(),
    last_read_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS conversation_members_user_idx ON conversation_members (user_id);

-- post_snapshot 保存转发时的动态摘要（类型、标题、封面、作者等），
-- 即使原动态之后被删除或改为私密，聊天记录里的卡片仍然可以正常展示。
CREATE TABLE IF NOT EXISTS messages (
    id uuid PRIMARY KEY,
    conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'post', 'image', 'system')),
    body text NOT NULL DEFAULT '',
    post_id uuid REFERENCES posts(id) ON DELETE SET NULL,
    post_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages (conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS messages_sender_idx ON messages (sender_id);
