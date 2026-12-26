package store

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"photrail/internal/model"
)

/* --------------------------- 用户模型配置 --------------------------- */

func (s *Store) GetAIUserSettings(ctx context.Context, userID string) (*model.AIUserSettings, error) {
	var st model.AIUserSettings
	err := s.Pool.QueryRow(ctx, `
		SELECT user_id, provider, base_url, model, api_key_cipher, updated_at
		FROM ai_user_settings WHERE user_id = $1`, userID).
		Scan(&st.UserID, &st.Provider, &st.BaseURL, &st.Model, &st.APIKeyCipher, &st.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &st, nil
}

func (s *Store) SaveAIUserSettings(ctx context.Context, st model.AIUserSettings) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO ai_user_settings (user_id, provider, base_url, model, api_key_cipher, updated_at)
		VALUES ($1, $2, $3, $4, $5, now())
		ON CONFLICT (user_id) DO UPDATE SET
			provider = EXCLUDED.provider,
			base_url = EXCLUDED.base_url,
			model = EXCLUDED.model,
			api_key_cipher = EXCLUDED.api_key_cipher,
			updated_at = now()`,
		st.UserID, st.Provider, st.BaseURL, st.Model, st.APIKeyCipher)
	return err
}

func (s *Store) DeleteAIUserSettings(ctx context.Context, userID string) (bool, error) {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM ai_user_settings WHERE user_id = $1`, userID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}

/* ------------------------------ AI 会话 ------------------------------ */

func (s *Store) CreateAIConversation(ctx context.Context, userID, title string) (*model.AIConversation, error) {
	if title == "" {
		title = "新对话"
	}
	var conv model.AIConversation
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO ai_conversations (id, user_id, title)
		VALUES ($1, $2, $3)
		RETURNING id, title, created_at, updated_at`, uuid.NewString(), userID, title).
		Scan(&conv.ID, &conv.Title, &conv.CreatedAt, &conv.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return &conv, nil
}

// ListAIConversations 只返回当前用户自己的会话。置顶会话排在最前，
// 其余按最近更新倒序；置顶组内按置顶时间倒序（后置顶的靠上）。
func (s *Store) ListAIConversations(ctx context.Context, userID string, limit int) ([]model.AIConversation, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT c.id, c.title,
		       COALESCE((
		           SELECT m.content FROM ai_messages m
		           WHERE m.conversation_id = c.id
		           ORDER BY m.created_at DESC, m.id DESC LIMIT 1
		       ), '') AS preview,
		       c.pinned_at IS NOT NULL AS pinned,
		       c.share_token IS NOT NULL AS shared,
		       c.created_at, c.updated_at
		FROM ai_conversations c
		WHERE c.user_id = $1
		ORDER BY (c.pinned_at IS NOT NULL) DESC, c.pinned_at DESC NULLS LAST, c.updated_at DESC
		LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []model.AIConversation{}
	for rows.Next() {
		var conv model.AIConversation
		if err := rows.Scan(&conv.ID, &conv.Title, &conv.Preview,
			&conv.Pinned, &conv.Shared, &conv.CreatedAt, &conv.UpdatedAt); err != nil {
			return nil, err
		}
		items = append(items, conv)
	}
	return items, rows.Err()
}

// GetAIConversation 同时校验归属：不属于该用户的会话视为不存在。
func (s *Store) GetAIConversation(ctx context.Context, id, userID string) (*model.AIConversation, error) {
	var conv model.AIConversation
	err := s.Pool.QueryRow(ctx, `
		SELECT id, title, pinned_at IS NOT NULL, share_token IS NOT NULL, created_at, updated_at
		FROM ai_conversations WHERE id = $1 AND user_id = $2`, id, userID).
		Scan(&conv.ID, &conv.Title, &conv.Pinned, &conv.Shared, &conv.CreatedAt, &conv.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &conv, nil
}

// RenameAIConversation 只改标题，不动 updated_at：重命名不应该把会话
// 顶到「最近对话」的最前面。
func (s *Store) RenameAIConversation(ctx context.Context, id, userID, title string) (bool, error) {
	tag, err := s.Pool.Exec(ctx, `
		UPDATE ai_conversations SET title = $3 WHERE id = $1 AND user_id = $2`, id, userID, title)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}

// SetAIConversationPinned 置顶时写入当前时间，取消置顶时清空。
func (s *Store) SetAIConversationPinned(ctx context.Context, id, userID string, pinned bool) (bool, error) {
	tag, err := s.Pool.Exec(ctx, `
		UPDATE ai_conversations
		SET pinned_at = CASE WHEN $3 THEN now() ELSE NULL END
		WHERE id = $1 AND user_id = $2`, id, userID, pinned)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}

// EnableAIConversationShare 开启只读分享，重复调用返回同一个 token。
// COALESCE 让「已有 token」和「首次生成」在一条语句里完成，避免并发点击
// 生成两个不同链接。
func (s *Store) EnableAIConversationShare(ctx context.Context, id, userID string) (string, bool, error) {
	var token string
	err := s.Pool.QueryRow(ctx, `
		UPDATE ai_conversations
		SET share_token = COALESCE(share_token, $3)
		WHERE id = $1 AND user_id = $2
		RETURNING share_token`, id, userID, newShareToken()).Scan(&token)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return token, true, nil
}

func (s *Store) DisableAIConversationShare(ctx context.Context, id, userID string) (bool, error) {
	tag, err := s.Pool.Exec(ctx, `
		UPDATE ai_conversations SET share_token = NULL WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}

// GetAISharedConversation 按分享 token 读取会话，不需要登录、也不校验用户。
// 调用方只能拿到标题与时间等公开信息。
func (s *Store) GetAISharedConversation(ctx context.Context, token string) (*model.AIConversation, error) {
	var conv model.AIConversation
	err := s.Pool.QueryRow(ctx, `
		SELECT id, title, created_at, updated_at
		FROM ai_conversations WHERE share_token = $1`, token).
		Scan(&conv.ID, &conv.Title, &conv.CreatedAt, &conv.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	conv.Shared = true
	return &conv, nil
}

func newShareToken() string {
	return strings.ReplaceAll(uuid.NewString(), "-", "")
}

func (s *Store) DeleteAIConversation(ctx context.Context, id, userID string) (bool, error) {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM ai_conversations WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}

func (s *Store) TouchAIConversation(ctx context.Context, id, title string) error {
	_, err := s.Pool.Exec(ctx, `
		UPDATE ai_conversations
		SET title = COALESCE(NULLIF($2, ''), title), updated_at = now()
		WHERE id = $1`, id, title)
	return err
}

/* ------------------------------ AI 消息 ------------------------------ */

func (s *Store) ListAIMessages(ctx context.Context, conversationID string, limit int) ([]model.AIMessage, error) {
	if limit <= 0 || limit > 200 {
		limit = 30
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT id, conversation_id, role, content, metadata, created_at
		FROM ai_messages
		WHERE conversation_id = $1
		ORDER BY created_at DESC, id DESC
		LIMIT $2`, conversationID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []model.AIMessage{}
	for rows.Next() {
		msg, err := scanAIMessage(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, *msg)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// 查询按时间倒序取最近 N 条，返回给调用方前恢复为时间正序。
	for i, j := 0, len(items)-1; i < j; i, j = i+1, j-1 {
		items[i], items[j] = items[j], items[i]
	}
	return items, nil
}

func (s *Store) AppendAIMessage(ctx context.Context, conversationID, role, content string, metadata map[string]any) (*model.AIMessage, error) {
	if metadata == nil {
		metadata = map[string]any{}
	}
	raw, err := json.Marshal(metadata)
	if err != nil {
		return nil, err
	}
	row := s.Pool.QueryRow(ctx, `
		INSERT INTO ai_messages (id, conversation_id, role, content, metadata)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, conversation_id, role, content, metadata, created_at`,
		uuid.NewString(), conversationID, role, content, raw)
	return scanAIMessage(row)
}

// AppendAIChatTurn 在一轮任务完成后，把用户提问和助手回复作为一组原子写入。
// 队列模式下消息不提前落库：任务成功或失败时才调用这里，避免刷新后出现
// 「有提问、没回复」的中间态。
func (s *Store) AppendAIChatTurn(
	ctx context.Context,
	conversationID, userContent, assistantContent string,
	metadata map[string]any,
) (*model.AIMessage, *model.AIMessage, error) {
	if metadata == nil {
		metadata = map[string]any{}
	}
	metaRaw, err := json.Marshal(metadata)
	if err != nil {
		return nil, nil, err
	}
	userMeta, _ := json.Marshal(map[string]any{})

	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// 同一事务里的 now() 是事务开始时间，两条消息会拿到完全相同的时间戳，
	// 排序时退化成按随机 UUID，可能把回复排到提问前面。用 clock_timestamp()
	// 保证用户消息在前、助手回复在后。
	userMsg, err := scanAIMessage(tx.QueryRow(ctx, `
		INSERT INTO ai_messages (id, conversation_id, role, content, metadata, created_at)
		VALUES ($1, $2, 'user', $3, $4, clock_timestamp())
		RETURNING id, conversation_id, role, content, metadata, created_at`,
		uuid.NewString(), conversationID, userContent, userMeta))
	if err != nil {
		return nil, nil, err
	}

	assistantMsg, err := scanAIMessage(tx.QueryRow(ctx, `
		INSERT INTO ai_messages (id, conversation_id, role, content, metadata, created_at)
		VALUES ($1, $2, 'assistant', $3, $4, clock_timestamp())
		RETURNING id, conversation_id, role, content, metadata, created_at`,
		uuid.NewString(), conversationID, assistantContent, metaRaw))
	if err != nil {
		return nil, nil, err
	}

	if _, err := tx.Exec(ctx, `UPDATE ai_conversations SET updated_at = now() WHERE id = $1`, conversationID); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, nil, err
	}
	return userMsg, assistantMsg, nil
}

func scanAIMessage(row scanner) (*model.AIMessage, error) {
	var msg model.AIMessage
	var metadata []byte
	err := row.Scan(&msg.ID, &msg.ConversationID, &msg.Role, &msg.Content, &metadata, &msg.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	msg.Metadata = map[string]any{}
	_ = json.Unmarshal(metadata, &msg.Metadata)
	if msg.Metadata == nil {
		msg.Metadata = map[string]any{}
	}
	return &msg, nil
}

/* ------------------------------ 统计报表 ------------------------------ */

// UserPostStats 汇总当前用户自己的动态表现。所有 SQL 都固定 user_id=$1，
// 不能通过参数读取别人的统计。
func (s *Store) UserPostStats(ctx context.Context, userID string, since time.Time) (*model.PostStats, error) {
	stats := &model.PostStats{
		Since:    since,
		ByType:   []model.PostStatBucket{},
		ByCity:   []model.PostStatBucket{},
		ByMonth:  []model.PostStatBucket{},
		TopPosts: []model.PostStatItem{},
	}
	stats.RangeDays = int(time.Since(since).Hours() / 24)
	if stats.RangeDays < 1 {
		stats.RangeDays = 1
	}

	if err := s.Pool.QueryRow(ctx, `
		SELECT COUNT(*),
		       COALESCE(SUM(like_count), 0),
		       COALESCE(SUM(comment_count), 0),
		       COALESCE(SUM(save_count), 0)
		FROM posts WHERE user_id = $1 AND created_at >= $2`, userID, since).
		Scan(&stats.TotalPosts, &stats.TotalLikes, &stats.TotalComments, &stats.TotalSaves); err != nil {
		return nil, err
	}

	if err := s.Pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM follows WHERE followee_id = $1),
			(SELECT COUNT(*) FROM follows WHERE follower_id = $1)`, userID).
		Scan(&stats.Followers, &stats.Following); err != nil {
		return nil, err
	}

	var err error
	if stats.ByType, err = s.postStatBuckets(ctx, userID, since, "type"); err != nil {
		return nil, err
	}
	if stats.ByCity, err = s.postStatBuckets(ctx, userID, since, "city"); err != nil {
		return nil, err
	}
	if stats.ByMonth, err = s.postStatBuckets(ctx, userID, since, "month"); err != nil {
		return nil, err
	}

	rows, err := s.Pool.Query(ctx, `
		SELECT id, title, type, city, like_count, comment_count, save_count, created_at
		FROM posts
		WHERE user_id = $1 AND created_at >= $2
		ORDER BY (like_count + comment_count * 2 + save_count) DESC, created_at DESC
		LIMIT 5`, userID, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var item model.PostStatItem
		if err := rows.Scan(&item.ID, &item.Title, &item.Type, &item.City, &item.Likes,
			&item.Comments, &item.Saves, &item.CreatedAt); err != nil {
			return nil, err
		}
		stats.TopPosts = append(stats.TopPosts, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return stats, nil
}

func (s *Store) postStatBuckets(ctx context.Context, userID string, since time.Time, dimension string) ([]model.PostStatBucket, error) {
	keyExpr := "type"
	filter := ""
	switch dimension {
	case "city":
		keyExpr = "NULLIF(city, '')"
		filter = "AND city <> ''"
	case "month":
		keyExpr = "to_char(date_trunc('month', created_at), 'YYYY-MM')"
	default:
		keyExpr = "type"
	}
	sql := `
		SELECT ` + keyExpr + ` AS key,
		       COUNT(*),
		       COALESCE(SUM(like_count), 0),
		       COALESCE(SUM(comment_count), 0),
		       COALESCE(SUM(save_count), 0)
		FROM posts
		WHERE user_id = $1 AND created_at >= $2 ` + filter + `
		GROUP BY 1
		ORDER BY 2 DESC
		LIMIT 12`
	rows, err := s.Pool.Query(ctx, sql, userID, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	buckets := []model.PostStatBucket{}
	for rows.Next() {
		var b model.PostStatBucket
		var key *string
		if err := rows.Scan(&key, &b.Posts, &b.Likes, &b.Comments, &b.Saves); err != nil {
			return nil, err
		}
		if key != nil {
			b.Key = *key
		}
		buckets = append(buckets, b)
	}
	return buckets, rows.Err()
}
