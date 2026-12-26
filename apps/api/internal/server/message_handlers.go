package server

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"photrail/internal/auth"
	"photrail/internal/model"
	"photrail/internal/realtime"
	"photrail/internal/store"
)

func truncateRunes(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max]) + "…"
}

func snapshotFromPost(p *model.Post) *model.PostSnapshot {
	snapshot := &model.PostSnapshot{
		ID:        p.ID,
		Type:      p.Type,
		Title:     p.Title,
		Content:   truncateRunes(p.Content, 160),
		City:      p.City,
		Media:     p.Media,
		Metadata:  p.Metadata,
		CreatedAt: p.CreatedAt,
	}
	if len(p.Media) > 0 {
		media := p.Media[0]
		snapshot.CoverURL = firstNonEmpty(media.ThumbURL, media.URL)
		snapshot.MediaKind = media.Kind
	}
	if v, ok := p.Metadata["guideId"].(string); ok {
		snapshot.GuideID = v
	}
	if v, ok := p.Metadata["routeId"].(string); ok {
		snapshot.RouteID = v
	}
	if p.User != nil {
		snapshot.Author = &model.SnapshotAuthor{
			ID:                p.User.ID,
			Username:          p.User.Username,
			DisplayName:       p.User.DisplayName,
			AvatarURL:         p.User.AvatarURL,
			Gender:            p.User.Gender,
			WatermarkTemplate: p.User.WatermarkTemplate,
			WatermarkEnabled:  p.User.WatermarkEnabled,
			CameraBrand:       p.User.CameraBrand,
			CameraBrandMark:   p.User.CameraBrandMark,
		}
	}
	return snapshot
}

// chatSocket 使用 query 参数里的 token 完成鉴权，然后升级为 WebSocket。
func (s *Server) chatSocket(c *gin.Context) {
	token := strings.TrimSpace(c.Query("token"))
	if token == "" {
		token = strings.TrimSpace(strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer "))
	}
	if token == "" {
		fail(c, http.StatusUnauthorized, "unauthorized", "请先登录")
		return
	}
	userID, err := auth.ParseToken(s.cfg.JWTSecret, token)
	if err != nil {
		fail(c, http.StatusUnauthorized, "unauthorized", "登录状态已失效，请重新登录")
		return
	}
	user, err := s.store.GetUserByID(c.Request.Context(), userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "连接聊天服务失败")
		return
	}
	if user == nil {
		fail(c, http.StatusUnauthorized, "unauthorized", "账号不存在")
		return
	}
	s.hub.ServeHTTP(c.Writer, c.Request, user.ID, user.Username)
}

func (s *Server) listConversations(c *gin.Context) {
	items, err := s.store.ListConversations(c.Request.Context(), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "加载会话失败")
		return
	}
	ok(c, gin.H{"items": items})
}

func (s *Server) openConversation(c *gin.Context) {
	var req struct {
		Username string `json:"username"`
		UserID   string `json:"userId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "会话请求格式有误")
		return
	}
	userID := currentUserID(c)
	peerID := strings.TrimSpace(req.UserID)
	if username := strings.TrimSpace(req.Username); username != "" {
		peer, err := s.store.GetUserByUsername(c.Request.Context(), username)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "查找用户失败")
			return
		}
		if peer == nil {
			fail(c, http.StatusNotFound, "not_found", "用户不存在")
			return
		}
		peerID = peer.ID
	}
	if peerID == "" {
		fail(c, http.StatusBadRequest, "bad_request", "请选择聊天对象")
		return
	}

	conv, err := s.store.EnsureDirectConversation(c.Request.Context(), userID, peerID)
	if errors.Is(err, store.ErrChatSelf) {
		fail(c, http.StatusBadRequest, "bad_request", "不能和自己聊天")
		return
	}
	if errors.Is(err, store.ErrChatPeerMissing) {
		fail(c, http.StatusNotFound, "not_found", "用户不存在")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "创建会话失败")
		return
	}
	// 让对方（以及自己的其它标签页）刷新会话列表。
	s.hub.BroadcastToUsers([]string{userID, peerID}, realtime.Event{
		Type:           "conversation",
		ConversationID: conv.ID,
	})
	ok(c, gin.H{"conversation": conv})
}

func (s *Server) listMessages(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "40"))
	messages, nextCursor, err := s.store.ListMessages(c.Request.Context(),
		c.Param("id"), currentUserID(c), strings.TrimSpace(c.Query("before")), limit)
	if errors.Is(err, store.ErrNotMember) {
		fail(c, http.StatusForbidden, "forbidden", "你不在这个会话中")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "加载消息失败")
		return
	}
	ok(c, gin.H{"items": messages, "nextCursor": nextCursor})
}

type sendMessageRequest struct {
	Kind      string `json:"kind"`
	Body      string `json:"body"`
	PostID    string `json:"postId"`
	ImageURL  string `json:"imageUrl"`
	StickerID string `json:"stickerId"`
	ReplyToID string `json:"replyToId"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
}

// validStickerID 只允许小写字母、数字、下划线与连字符，避免把任意内容写进消息元数据。
func validStickerID(id string) bool {
	if id == "" || len(id) > 64 {
		return false
	}
	for _, r := range id {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '_', r == '-':
		default:
			return false
		}
	}
	return true
}

func (s *Server) sendMessage(c *gin.Context) {
	var req sendMessageRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "消息格式有误")
		return
	}
	convID := c.Param("id")
	userID := currentUserID(c)

	kind := strings.TrimSpace(req.Kind)
	if kind == "" {
		kind = "text"
	}
	body := strings.TrimSpace(req.Body)
	var snapshot *model.PostSnapshot
	var postID string
	metadata := map[string]any{}

	switch kind {
	case "text":
		if n := len([]rune(body)); n == 0 {
			fail(c, http.StatusBadRequest, "bad_request", "消息不能为空")
			return
		} else if n > 2000 {
			fail(c, http.StatusBadRequest, "bad_request", "消息请控制在 2000 字以内")
			return
		}
	case "post":
		postID = strings.TrimSpace(req.PostID)
		if postID == "" {
			fail(c, http.StatusBadRequest, "bad_request", "缺少要转发的动态")
			return
		}
		post, err := s.store.GetPost(c.Request.Context(), postID, userID)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "读取动态失败")
			return
		}
		if post == nil {
			fail(c, http.StatusNotFound, "not_found", "动态不存在或已删除")
			return
		}
		if post.Visibility != "public" && (post.User == nil || post.User.ID != userID) {
			fail(c, http.StatusForbidden, "forbidden", "无法转发私密动态")
			return
		}
		snapshot = snapshotFromPost(post)
		body = truncateRunes(body, 500)
	case "image":
		imageURL := strings.TrimSpace(req.ImageURL)
		if imageURL == "" || len(imageURL) > 2048 {
			fail(c, http.StatusBadRequest, "bad_request", "图片地址无效")
			return
		}
		metadata["url"] = imageURL
		if req.Width > 0 {
			metadata["width"] = req.Width
		}
		if req.Height > 0 {
			metadata["height"] = req.Height
		}
		body = truncateRunes(body, 500)
	case "sticker":
		stickerID := strings.TrimSpace(req.StickerID)
		if !validStickerID(stickerID) {
			fail(c, http.StatusBadRequest, "bad_request", "表情包无效")
			return
		}
		body = strings.TrimSpace(body)
		if body == "" || len([]rune(body)) > 32 {
			fail(c, http.StatusBadRequest, "bad_request", "表情包内容无效")
			return
		}
		metadata["stickerId"] = stickerID
	default:
		fail(c, http.StatusBadRequest, "bad_request", "不支持的消息类型")
		return
	}

	// 引用回复：由服务端按原消息生成摘要，避免客户端伪造引用内容。
	if replyToID := strings.TrimSpace(req.ReplyToID); replyToID != "" {
		quoted, err := s.store.GetMessage(c.Request.Context(), convID, replyToID)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "读取引用消息失败")
			return
		}
		if quoted == nil {
			fail(c, http.StatusBadRequest, "bad_request", "引用的消息不存在或已删除")
			return
		}
		senderName := "对方"
		if quoted.User != nil && quoted.User.DisplayName != "" {
			senderName = quoted.User.DisplayName
		}
		quote := map[string]any{
			"messageId":  quoted.ID,
			"senderId":   quoted.SenderID,
			"senderName": senderName,
			"kind":       quoted.Kind,
			"body":       truncateRunes(quoted.Body, 120),
		}
		if quoted.Post != nil && quoted.Post.Title != "" {
			quote["postTitle"] = quoted.Post.Title
		}
		metadata["replyTo"] = quote
	}

	msg, err := s.store.CreateMessage(c.Request.Context(), store.CreateMessageInput{
		ConversationID: convID,
		SenderID:       userID,
		Kind:           kind,
		Body:           body,
		PostID:         postID,
		PostSnapshot:   snapshot,
		Metadata:       metadata,
	})
	if errors.Is(err, store.ErrNotMember) {
		fail(c, http.StatusForbidden, "forbidden", "你不在这个会话中")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "发送消息失败")
		return
	}

	members, err := s.store.ConversationMemberIDs(c.Request.Context(), convID)
	if err == nil {
		s.hub.BroadcastToUsers(members, realtime.Event{
			Type:           "message",
			ConversationID: convID,
			Message:        msg,
		})
	}
	ok(c, gin.H{"message": msg})
}

// deleteMessage 撤回自己发送的消息；对方（以及自己的其它标签页）实时移除。
func (s *Server) deleteMessage(c *gin.Context) {
	convID := c.Param("id")
	msgID := c.Param("messageId")
	userID := currentUserID(c)
	ctx := c.Request.Context()

	members, _ := s.store.ConversationMemberIDs(ctx, convID)
	err := s.store.DeleteMessage(ctx, convID, msgID, userID)
	if errors.Is(err, store.ErrNotMember) {
		fail(c, http.StatusForbidden, "forbidden", "你不在这个会话中")
		return
	}
	if errors.Is(err, store.ErrMessageNotFound) {
		fail(c, http.StatusNotFound, "not_found", "消息不存在或已删除")
		return
	}
	if errors.Is(err, store.ErrMessageNotOwned) {
		fail(c, http.StatusForbidden, "forbidden", "只能删除自己发送的消息")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "删除消息失败")
		return
	}
	s.hub.BroadcastToUsers(members, realtime.Event{
		Type:           "message_deleted",
		ConversationID: convID,
		MessageID:      msgID,
	})
	ok(c, gin.H{"deleted": true})
}

// deleteConversation 删除会话并清空聊天记录；单聊对双方同时生效。
func (s *Server) deleteConversation(c *gin.Context) {
	convID := c.Param("id")
	ctx := c.Request.Context()

	userID := currentUserID(c)
	members, _ := s.store.ConversationMemberIDs(ctx, convID)
	err := s.store.DeleteConversation(ctx, convID, userID)
	if errors.Is(err, store.ErrNotMember) {
		fail(c, http.StatusForbidden, "forbidden", "你不在这个会话中")
		return
	}
	if errors.Is(err, store.ErrConversationGone) {
		fail(c, http.StatusNotFound, "not_found", "会话不存在或已删除")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "删除会话失败")
		return
	}
	s.hub.BroadcastToUsers(members, realtime.Event{
		Type:           "conversation_deleted",
		ConversationID: convID,
		UserID:         userID,
	})
	ok(c, gin.H{"deleted": true})
}

func (s *Server) readConversation(c *gin.Context) {
	convID := c.Param("id")
	userID := currentUserID(c)
	readAt, err := s.store.MarkConversationRead(c.Request.Context(), convID, userID)
	if errors.Is(err, store.ErrNotMember) {
		fail(c, http.StatusForbidden, "forbidden", "你不在这个会话中")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "更新已读状态失败")
		return
	}
	if members, err := s.store.ConversationMemberIDs(c.Request.Context(), convID); err == nil {
		s.hub.BroadcastToUsers(members, realtime.Event{
			Type:           "read",
			ConversationID: convID,
			UserID:         userID,
			ReadAt:         readAt.UTC().Format(time.RFC3339Nano),
		})
	}
	ok(c, gin.H{"readAt": readAt})
}

func (s *Server) unreadTotal(c *gin.Context) {
	total, err := s.store.UnreadTotal(c.Request.Context(), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取未读消息失败")
		return
	}
	ok(c, gin.H{"count": total})
}

func (s *Server) searchChatUsers(c *gin.Context) {
	users, err := s.store.SearchChatUsers(c.Request.Context(),
		strings.TrimSpace(c.Query("q")), currentUserID(c), 20)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "搜索用户失败")
		return
	}
	ok(c, gin.H{"items": users})
}

// handleChatClientMessage 处理 WebSocket 上行事件（目前只有输入状态）。
func (s *Server) handleChatClientMessage(userID, username string, msg realtime.ClientMessage) {
	if msg.Type != "typing" || msg.ConversationID == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	members, err := s.store.ConversationMemberIDs(ctx, msg.ConversationID)
	if err != nil {
		return
	}
	found := false
	others := make([]string, 0, len(members))
	for _, id := range members {
		if id == userID {
			found = true
			continue
		}
		others = append(others, id)
	}
	if !found {
		return
	}
	s.hub.BroadcastToUsers(others, realtime.Event{
		Type:           "typing",
		ConversationID: msg.ConversationID,
		UserID:         userID,
		Username:       username,
	})
}
