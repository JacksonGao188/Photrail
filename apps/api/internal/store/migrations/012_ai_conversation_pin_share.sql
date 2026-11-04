-- 会话置顶与只读分享。
-- pinned_at 非空表示置顶（值为置顶时间，置顶列表内也按它倒序）；
-- share_token 只有在用户主动开启分享时生成，持有链接的人可以只读查看该会话。
ALTER TABLE ai_conversations
    ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
    ADD COLUMN IF NOT EXISTS share_token text;

-- 分享链接按 token 查询，因此加唯一索引；未分享的会话不参与索引。
CREATE UNIQUE INDEX IF NOT EXISTS ai_conversations_share_token_idx
    ON ai_conversations (share_token)
    WHERE share_token IS NOT NULL;
