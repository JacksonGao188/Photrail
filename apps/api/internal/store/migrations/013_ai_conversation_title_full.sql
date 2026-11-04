-- 旧版本会自动把会话标题截断为「首行前 20 个字 + …」，
-- 导致前端 hover 时也无法看到完整标题。这里从首条用户消息回填完整标题。
-- 只更新仍等于旧规则生成结果的标题，避免覆盖用户手动重命名的会话。
WITH first_user AS (
    SELECT DISTINCT ON (conversation_id)
           conversation_id,
           content
    FROM ai_messages
    WHERE role = 'user'
    ORDER BY conversation_id, created_at ASC, id ASC
), normalized AS (
    SELECT conversation_id,
           btrim(
               regexp_replace(
                   btrim(split_part(content, E'\n', 1), E' \t\r\n'),
                   '^[#>\-* ]+',
                   ''
               ),
               E' \t\r\n'
           ) AS title
    FROM first_user
)
UPDATE ai_conversations c
SET title = n.title
FROM normalized n
WHERE n.conversation_id = c.id
  AND char_length(n.title) > 20
  AND c.title = left(n.title, 20) || '…';
