-- 私信新增表情包消息：kind = 'sticker'，body 保存表情字符用于预览与降级，
-- metadata.stickerId 记录客户端表情包目录中的贴纸 ID。
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_kind_check;
ALTER TABLE messages ADD CONSTRAINT messages_kind_check
    CHECK (kind IN ('text', 'post', 'image', 'sticker', 'system'));
