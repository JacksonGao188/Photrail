package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"photrail/internal/model"
)

var (
	ErrChatSelf         = errors.New("cannot start a conversation with yourself")
	ErrChatPeerMissing  = errors.New("chat peer not found")
	ErrNotMember        = errors.New("not a conversation member")
	ErrMessageNotFound  = errors.New("message not found")
	ErrMessageNotOwned  = errors.New("can only delete your own messages")
	ErrConversationGone = errors.New("conversation not found")
)

const messageColumns = `m.id, m.conversation_id, m.sender_id, m.kind, m.body, m.post_snapshot, m.metadata, m.created_at`

func decodePostSnapshot(raw []byte) *model.PostSnapshot {
	if len(raw) == 0 || string(raw) == "null" || string(raw) == "{}" {
		return nil
	}
	var snapshot model.PostSnapshot
	if err := json.Unmarshal(raw, &snapshot); err != nil || snapshot.ID == "" {
		return nil
	}
	return &snapshot
}

func scanMessage(row scanner) (*model.Message, error) {
	var msg model.Message
	var snapshot, metadata []byte
	err := row.Scan(&msg.ID, &msg.ConversationID, &msg.SenderID, &msg.Kind, &msg.Body,
		&snapshot, &metadata, &msg.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	msg.Post = decodePostSnapshot(snapshot)
	msg.Metadata = map[string]any{}
	_ = json.Unmarshal(metadata, &msg.Metadata)
	if msg.Metadata == nil {
		msg.Metadata = map[string]any{}
	}
	return &msg, nil
}

// EnsureDirectConversation 返回两个用户之间的单聊；不存在时创建。
// 两个用户 UUID 排序后拼接成 direct_key，配合唯一索引保证并发下也只有一条会话。
func (s *Store) EnsureDirectConversation(ctx context.Context, userID, peerID string) (*model.Conversation, error) {
	if userID == "" || peerID == "" {
		return nil, ErrChatPeerMissing
	}
	if userID == peerID {
		return nil, ErrChatSelf
	}
	peer, err := s.GetUserByID(ctx, peerID)
	if err != nil {
		return nil, err
	}
	if peer == nil {
		return nil, ErrChatPeerMissing
	}

	ids := []string{userID, peerID}
	sort.Strings(ids)
	key := ids[0] + ":" + ids[1]

	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	convID := uuid.NewString()
	if err := tx.QueryRow(ctx, `
		INSERT INTO conversations (id, kind, direct_key, created_by)
		VALUES ($1, 'direct', $2, $3)
		ON CONFLICT (direct_key) DO UPDATE SET updated_at = conversations.updated_at
		RETURNING id`, convID, key, userID).Scan(&convID); err != nil {
		return nil, fmt.Errorf("ensure conversation: %w", err)
	}
	for _, id := range ids {
		if _, err := tx.Exec(ctx, `
			INSERT INTO conversation_members (conversation_id, user_id)
			VALUES ($1, $2) ON CONFLICT DO NOTHING`, convID, id); err != nil {
			return nil, fmt.Errorf("add conversation member: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetConversation(ctx, convID, userID)
}

func (s *Store) GetConversation(ctx context.Context, convID, viewerID string) (*model.Conversation, error) {
	var conv model.Conversation
	err := s.Pool.QueryRow(ctx, `
		SELECT c.id, c.kind, c.title, c.created_at, c.updated_at
		FROM conversations c
		JOIN conversation_members cm ON cm.conversation_id = c.id
		WHERE c.id = $1 AND cm.user_id = $2`, convID, viewerID).
		Scan(&conv.ID, &conv.Kind, &conv.Title, &conv.CreatedAt, &conv.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	convs := []model.Conversation{conv}
	if err := s.attachConversationMembers(ctx, convs, viewerID); err != nil {
		return nil, err
	}
	if err := s.attachConversationLastMessages(ctx, convs); err != nil {
		return nil, err
	}
	if err := s.attachConversationUnread(ctx, convs, viewerID); err != nil {
		return nil, err
	}
	return &convs[0], nil
}

func (s *Store) ListConversations(ctx context.Context, userID string) ([]model.Conversation, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT c.id, c.kind, c.title, c.created_at, c.updated_at
		FROM conversation_members cm
		JOIN conversations c ON c.id = cm.conversation_id
		WHERE cm.user_id = $1
		ORDER BY c.updated_at DESC, c.id DESC
		LIMIT 100`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	convs := []model.Conversation{}
	for rows.Next() {
		var conv model.Conversation
		if err := rows.Scan(&conv.ID, &conv.Kind, &conv.Title, &conv.CreatedAt, &conv.UpdatedAt); err != nil {
			return nil, err
		}
		convs = append(convs, conv)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := s.attachConversationMembers(ctx, convs, userID); err != nil {
		return nil, err
	}
	if err := s.attachConversationLastMessages(ctx, convs); err != nil {
		return nil, err
	}
	if err := s.attachConversationUnread(ctx, convs, userID); err != nil {
		return nil, err
	}
	return convs, nil
}

func conversationIDs(convs []model.Conversation) []string {
	ids := make([]string, 0, len(convs))
	for i := range convs {
		ids = append(ids, convs[i].ID)
	}
	return ids
}

func (s *Store) attachConversationMembers(ctx context.Context, convs []model.Conversation, viewerID string) error {
	if len(convs) == 0 {
		return nil
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT cm.conversation_id, u.id, u.username, u.display_name, u.avatar_url, u.bio, u.gender,
		       u.home_city, u.watermark_template, u.watermark_enabled, u.camera_brand, u.camera_brand_mark, u.created_at
		FROM conversation_members cm
		JOIN users u ON u.id = cm.user_id
		WHERE cm.conversation_id = ANY($1::uuid[])
		ORDER BY cm.joined_at ASC`, conversationIDs(convs))
	if err != nil {
		return err
	}
	defer rows.Close()

	members := map[string][]model.User{}
	for rows.Next() {
		var convID string
		var u model.User
		if err := rows.Scan(&convID, &u.ID, &u.Username, &u.DisplayName, &u.AvatarURL, &u.Bio, &u.Gender,
			&u.HomeCity, &u.WatermarkTemplate, &u.WatermarkEnabled, &u.CameraBrand, &u.CameraBrandMark, &u.CreatedAt); err != nil {
			return err
		}
		members[convID] = append(members[convID], u)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range convs {
		list := members[convs[i].ID]
		if list == nil {
			list = []model.User{}
		}
		convs[i].Members = list
		for j := range list {
			if list[j].ID != viewerID {
				other := list[j]
				convs[i].OtherUser = &other
				break
			}
		}
	}
	return nil
}

func (s *Store) attachConversationLastMessages(ctx context.Context, convs []model.Conversation) error {
	if len(convs) == 0 {
		return nil
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT DISTINCT ON (m.conversation_id)
		       m.id, m.conversation_id, m.sender_id, m.kind, m.body, m.post_snapshot, m.metadata, m.created_at
		FROM messages m
		WHERE m.conversation_id = ANY($1::uuid[])
		ORDER BY m.conversation_id, m.created_at DESC, m.id DESC`, conversationIDs(convs))
	if err != nil {
		return err
	}
	defer rows.Close()

	last := map[string]*model.Message{}
	for rows.Next() {
		msg, err := scanMessage(rows)
		if err != nil {
			return err
		}
		if msg != nil {
			last[msg.ConversationID] = msg
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range convs {
		convs[i].LastMessage = last[convs[i].ID]
	}
	return nil
}

func (s *Store) attachConversationUnread(ctx context.Context, convs []model.Conversation, viewerID string) error {
	if len(convs) == 0 {
		return nil
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT m.conversation_id, count(*)
		FROM messages m
		JOIN conversation_members cm
		  ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
		WHERE m.conversation_id = ANY($2::uuid[])
		  AND m.sender_id <> $1
		  AND m.created_at > cm.last_read_at
		GROUP BY m.conversation_id`, viewerID, conversationIDs(convs))
	if err != nil {
		return err
	}
	defer rows.Close()

	counts := map[string]int{}
	for rows.Next() {
		var convID string
		var n int
		if err := rows.Scan(&convID, &n); err != nil {
			return err
		}
		counts[convID] = n
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range convs {
		convs[i].Unread = counts[convs[i].ID]
	}
	return nil
}

func (s *Store) IsConversationMember(ctx context.Context, convID, userID string) (bool, error) {
	var exists bool
	err := s.Pool.QueryRow(ctx,
		`SELECT EXISTS(SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2)`,
		convID, userID).Scan(&exists)
	return exists, err
}

func (s *Store) ConversationMemberIDs(ctx context.Context, convID string) ([]string, error) {
	rows, err := s.Pool.Query(ctx,
		`SELECT user_id FROM conversation_members WHERE conversation_id = $1`, convID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// GetMessage 读取会话内的单条消息（含发送者），用于引用回复时生成可信摘要。
func (s *Store) GetMessage(ctx context.Context, convID, msgID string) (*model.Message, error) {
	msg, err := scanMessage(s.Pool.QueryRow(ctx,
		`SELECT `+messageColumns+` FROM messages m WHERE m.id = $1 AND m.conversation_id = $2`,
		msgID, convID))
	if err != nil || msg == nil {
		return msg, err
	}
	list := []model.Message{*msg}
	if err := s.attachMessageUsers(ctx, list); err != nil {
		return nil, err
	}
	return &list[0], nil
}

// DeleteMessage 删除一条自己发送的消息，返回后调用方负责广播实时事件。
func (s *Store) DeleteMessage(ctx context.Context, convID, msgID, userID string) error {
	var senderID string
	err := s.Pool.QueryRow(ctx,
		`SELECT sender_id FROM messages WHERE id = $1 AND conversation_id = $2`,
		msgID, convID).Scan(&senderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMessageNotFound
	}
	if err != nil {
		return err
	}
	member, err := s.IsConversationMember(ctx, convID, userID)
	if err != nil {
		return err
	}
	if !member {
		return ErrNotMember
	}
	if senderID != userID {
		return ErrMessageNotOwned
	}
	_, err = s.Pool.Exec(ctx, `DELETE FROM messages WHERE id = $1`, msgID)
	return err
}

// DeleteConversation 删除会话及其全部消息（消息与会话成员通过外键级联删除）。
// 单聊对双方同时生效，符合“删除联系人同时清空聊天记录”的预期。
func (s *Store) DeleteConversation(ctx context.Context, convID, userID string) error {
	member, err := s.IsConversationMember(ctx, convID, userID)
	if err != nil {
		return err
	}
	if !member {
		var exists bool
		if err := s.Pool.QueryRow(ctx,
			`SELECT EXISTS(SELECT 1 FROM conversations WHERE id = $1)`, convID).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return ErrConversationGone
		}
		return ErrNotMember
	}
	tag, err := s.Pool.Exec(ctx, `DELETE FROM conversations WHERE id = $1`, convID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrConversationGone
	}
	return nil
}

func (s *Store) ChatPeerIDs(ctx context.Context, userID string) ([]string, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT DISTINCT other.user_id
		FROM conversation_members mine
		JOIN conversation_members other ON other.conversation_id = mine.conversation_id
		WHERE mine.user_id = $1 AND other.user_id <> $1`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// ListMessages 返回一页消息（按时间正序）。before 为上一页最旧一条的游标。
func (s *Store) ListMessages(ctx context.Context, convID, userID, before string, limit int) ([]model.Message, string, error) {
	if limit <= 0 || limit > 60 {
		limit = 40
	}
	member, err := s.IsConversationMember(ctx, convID, userID)
	if err != nil {
		return nil, "", err
	}
	if !member {
		return nil, "", ErrNotMember
	}

	args := []any{convID}
	where := []string{"m.conversation_id = $1"}
	if before != "" {
		if ts, id, valid := decodeCursor(before); valid {
			args = append(args, ts)
			p1 := "$" + itoa(len(args))
			args = append(args, id)
			p2 := "$" + itoa(len(args))
			where = append(where, "(m.created_at, m.id) < ("+p1+", "+p2+")")
		}
	}
	args = append(args, limit+1)
	sql := `SELECT ` + messageColumns + `
		FROM messages m
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY m.created_at DESC, m.id DESC
		LIMIT $` + itoa(len(args))

	rows, err := s.Pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()

	msgs := []model.Message{}
	for rows.Next() {
		msg, err := scanMessage(rows)
		if err != nil {
			return nil, "", err
		}
		if msg != nil {
			msgs = append(msgs, *msg)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(msgs) > limit {
		msgs = msgs[:limit]
		oldest := msgs[len(msgs)-1]
		nextCursor = encodeCursor(oldest.CreatedAt, oldest.ID)
	}
	for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
		msgs[i], msgs[j] = msgs[j], msgs[i]
	}
	if err := s.attachMessageUsers(ctx, msgs); err != nil {
		return nil, "", err
	}
	return msgs, nextCursor, nil
}

func (s *Store) attachMessageUsers(ctx context.Context, msgs []model.Message) error {
	if len(msgs) == 0 {
		return nil
	}
	seen := map[string]bool{}
	ids := make([]string, 0, len(msgs))
	for _, m := range msgs {
		if !seen[m.SenderID] {
			seen[m.SenderID] = true
			ids = append(ids, m.SenderID)
		}
	}
	rows, err := s.Pool.Query(ctx,
		`SELECT `+userColumns+` FROM users WHERE id = ANY($1::uuid[])`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	byID := map[string]*model.User{}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return err
		}
		if u != nil {
			byID[u.ID] = u
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range msgs {
		if u := byID[msgs[i].SenderID]; u != nil {
			msgs[i].User = u
		}
	}
	return nil
}

type CreateMessageInput struct {
	ConversationID string
	SenderID       string
	Kind           string
	Body           string
	PostID         string
	PostSnapshot   *model.PostSnapshot
	Metadata       map[string]any
}

func (s *Store) CreateMessage(ctx context.Context, in CreateMessageInput) (*model.Message, error) {
	snapshot := []byte("{}")
	if in.PostSnapshot != nil {
		raw, err := json.Marshal(in.PostSnapshot)
		if err != nil {
			return nil, err
		}
		snapshot = raw
	}
	if in.Metadata == nil {
		in.Metadata = map[string]any{}
	}
	metadata, err := json.Marshal(in.Metadata)
	if err != nil {
		return nil, err
	}

	msgID := uuid.NewString()
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var createdAt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO messages (id, conversation_id, sender_id, kind, body, post_id, post_snapshot, metadata)
		SELECT $1, $2, $3, $4, $5, NULLIF($6, '')::uuid, $7, $8
		WHERE EXISTS (
			SELECT 1 FROM conversation_members
			WHERE conversation_id = $2 AND user_id = $3
		)
		RETURNING created_at`,
		msgID, in.ConversationID, in.SenderID, in.Kind, in.Body, in.PostID, snapshot, metadata).
		Scan(&createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotMember
	}
	if err != nil {
		return nil, fmt.Errorf("insert message: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE conversations SET updated_at = now() WHERE id = $1`, in.ConversationID); err != nil {
		return nil, fmt.Errorf("touch conversation: %w", err)
	}
	if _, err := tx.Exec(ctx,
		`UPDATE conversation_members SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2`,
		in.ConversationID, in.SenderID); err != nil {
		return nil, fmt.Errorf("mark sender read: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	msg := &model.Message{
		ID:             msgID,
		ConversationID: in.ConversationID,
		SenderID:       in.SenderID,
		Kind:           in.Kind,
		Body:           in.Body,
		Post:           in.PostSnapshot,
		Metadata:       in.Metadata,
		CreatedAt:      createdAt,
	}
	if u, err := s.GetUserByID(ctx, in.SenderID); err == nil && u != nil {
		msg.User = u
	}
	return msg, nil
}

func (s *Store) MarkConversationRead(ctx context.Context, convID, userID string) (time.Time, error) {
	var readAt time.Time
	err := s.Pool.QueryRow(ctx, `
		UPDATE conversation_members SET last_read_at = now()
		WHERE conversation_id = $1 AND user_id = $2
		RETURNING last_read_at`, convID, userID).Scan(&readAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return time.Time{}, ErrNotMember
	}
	return readAt, err
}

func (s *Store) UnreadTotal(ctx context.Context, userID string) (int, error) {
	var total int
	err := s.Pool.QueryRow(ctx, `
		SELECT COALESCE(sum(cnt), 0)::int FROM (
			SELECT count(*) AS cnt
			FROM messages m
			JOIN conversation_members cm
			  ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
			WHERE m.sender_id <> $1 AND m.created_at > cm.last_read_at
			GROUP BY m.conversation_id
		) t`, userID).Scan(&total)
	return total, err
}

// SearchChatUsers 用于发起新聊天：优先匹配用户名/昵称，空查询时按关注者数量推荐。
func (s *Store) SearchChatUsers(ctx context.Context, query, excludeID string, limit int) ([]model.User, error) {
	if limit <= 0 || limit > 30 {
		limit = 20
	}
	q := strings.TrimSpace(query)
	like := "%" + q + "%"
	rows, err := s.Pool.Query(ctx, `
		SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio, u.gender, u.home_city,
		       u.watermark_template, u.watermark_enabled, u.camera_brand, u.camera_brand_mark, u.follow_lists_public, u.footprints_public, u.created_at
		FROM users u
		WHERE u.id <> $1 AND ($2 = '' OR u.username ILIKE $3 OR u.display_name ILIKE $3)
		ORDER BY (lower(u.username) = lower($2)) DESC,
		         (SELECT count(*) FROM follows f WHERE f.followee_id = u.id) DESC,
		         u.username ASC
		LIMIT $4`, excludeID, q, like, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	users := []model.User{}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		if u != nil {
			users = append(users, *u)
		}
	}
	return users, rows.Err()
}
