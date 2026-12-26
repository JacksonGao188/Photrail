// Package assistant 实现「AI 助手」的工具层与对话编排。
//
// 安全边界：所有工具都只使用构造时注入的当前登录用户身份。模型不能通过
// 参数指定 user_id，因此无法读写别人的私有数据；修改类工具在 SQL 层还会
// 再带一次 user_id 条件，形成双重校验。
package assistant

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"photrail/internal/ai"
	"photrail/internal/model"
	"photrail/internal/realtime"
	"photrail/internal/store"
)

type toolbox struct {
	store *store.Store
	hub   *realtime.Hub
	user  *model.User
}

func newToolbox(st *store.Store, hub *realtime.Hub, user *model.User) *toolbox {
	return &toolbox{store: st, hub: hub, user: user}
}

func objectSchema(properties map[string]any, required ...string) map[string]any {
	return map[string]any{
		"type":       "object",
		"properties": properties,
		"required":   required,
	}
}

func (t *toolbox) Definitions() []ai.ChatTool {
	return []ai.ChatTool{
		{
			Name: "get_my_post_stats",
			Description: `生成当前登录用户自己的动态统计报表：动态数量、获赞、评论、收藏、粉丝/关注数，` +
				`以及按类型、城市、月份聚合的数据和表现最好的动态。只统计自己的数据。` +
				`用户问“我的数据/报表/最近表现/哪篇最受欢迎”时使用。`,
			Parameters: objectSchema(map[string]any{
				"rangeDays": map[string]any{
					"type":        "integer",
					"description": "统计最近多少天，默认 30，最大 3650（约等于全部）。",
				},
			}),
		},
		{
			Name: "search_posts",
			Description: `查询动态。可以按关键词、城市、类型、作者用户名筛选。` +
				`只能看到公开动态和自己发布的全部动态（含私密）；不能看到别人的私密动态。`,
			Parameters: objectSchema(map[string]any{
				"query":    map[string]any{"type": "string", "description": "标题/正文/标签关键词"},
				"city":     map[string]any{"type": "string", "description": "城市，例如 杭州"},
				"type":     map[string]any{"type": "string", "enum": []string{"photo", "video", "text", "guide"}, "description": "动态类型"},
				"username": map[string]any{"type": "string", "description": "作者用户名（不含 @）"},
				"limit":    map[string]any{"type": "integer", "description": "返回数量，1-10，默认 6"},
			}),
		},
		{
			Name: "get_post_detail",
			Description: `读取一条动态的详情（正文、作者、互动数据）。` +
				`别人的私密动态不可见；自己的动态始终可见。`,
			Parameters: objectSchema(map[string]any{
				"postId": map[string]any{"type": "string", "description": "动态 ID"},
			}, "postId"),
		},
		{
			Name: "create_post",
			Description: `以当前登录用户的身份发布一条纯文字动态。发布前请先和用户确认标题与正文。` +
				`不能替别人发布，也不能发布图片/视频（缺少媒体文件）。`,
			Parameters: objectSchema(map[string]any{
				"title":      map[string]any{"type": "string", "description": "标题，可留空自动截取正文"},
				"content":    map[string]any{"type": "string", "description": "正文，1-3000 字"},
				"city":       map[string]any{"type": "string", "description": "城市，可选"},
				"tags":       map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "标签，最多 8 个"},
				"visibility": map[string]any{"type": "string", "enum": []string{"public", "private"}, "description": "默认 public"},
			}, "content"),
		},
		{
			Name: "update_post",
			Description: `修改当前登录用户自己发布的动态。只能修改自己的动态，` +
				`修改别人的动态会失败。只传需要变更的字段。`,
			Parameters: objectSchema(map[string]any{
				"postId":     map[string]any{"type": "string", "description": "要修改的动态 ID"},
				"title":      map[string]any{"type": "string"},
				"content":    map[string]any{"type": "string"},
				"city":       map[string]any{"type": "string"},
				"tags":       map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
				"visibility": map[string]any{"type": "string", "enum": []string{"public", "private"}},
			}, "postId"),
		},
		{
			Name: "delete_post",
			Description: `删除当前登录用户自己的动态。只能删自己的，不能删别人的。` +
				`第一次调用必须传 confirm=false 用于向用户复述并请求确认；用户明确同意后，再传 confirm=true 真正删除。`,
			Parameters: objectSchema(map[string]any{
				"postId":  map[string]any{"type": "string", "description": "要删除的动态 ID"},
				"confirm": map[string]any{"type": "boolean", "description": "是否已获得用户明确确认"},
			}, "postId", "confirm"),
		},
		{
			Name: "send_direct_message",
			Description: `以当前登录用户的身份给另一个用户发送私信。` +
				`第一次调用必须传 confirm=false 用于向用户复述收件人和内容；用户明确同意后，再传 confirm=true 真正发送。`,
			Parameters: objectSchema(map[string]any{
				"username": map[string]any{"type": "string", "description": "收件人用户名，不含 @"},
				"body":     map[string]any{"type": "string", "description": "消息正文，1-2000 字"},
				"confirm":  map[string]any{"type": "boolean", "description": "是否已获得用户明确确认"},
			}, "username", "body", "confirm"),
		},
		{
			Name:        "search_users",
			Description: `按用户名或昵称搜索用户，用于确认私信收件人。只返回公开资料。`,
			Parameters: objectSchema(map[string]any{
				"query": map[string]any{"type": "string", "description": "用户名或昵称关键词"},
			}, "query"),
		},
	}
}

func (t *toolbox) Execute(ctx context.Context, name string, input json.RawMessage) (string, error) {
	switch name {
	case "get_my_post_stats":
		return t.getMyPostStats(ctx, input)
	case "search_posts":
		return t.searchPosts(ctx, input)
	case "get_post_detail":
		return t.getPostDetail(ctx, input)
	case "create_post":
		return t.createPost(ctx, input)
	case "update_post":
		return t.updatePost(ctx, input)
	case "delete_post":
		return t.deletePost(ctx, input)
	case "send_direct_message":
		return t.sendDirectMessage(ctx, input)
	case "search_users":
		return t.searchUsers(ctx, input)
	default:
		return "", fmt.Errorf("未知工具：%s", name)
	}
}

/* ------------------------------ 查询类工具 ------------------------------ */

func (t *toolbox) getMyPostStats(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		RangeDays int `json:"rangeDays"`
	}
	_ = json.Unmarshal(raw, &in)
	days := in.RangeDays
	if days <= 0 {
		days = 30
	}
	if days > 3650 {
		days = 3650
	}
	since := time.Now().AddDate(0, 0, -days)
	stats, err := t.store.UserPostStats(ctx, t.user.ID, since)
	if err != nil {
		return "", fmt.Errorf("查询统计数据失败: %w", err)
	}
	return mustJSON(map[string]any{
		"scope":    "仅当前用户自己的动态",
		"username": t.user.Username,
		"stats":    stats,
	}), nil
}

func (t *toolbox) searchPosts(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		Query    string `json:"query"`
		City     string `json:"city"`
		Type     string `json:"type"`
		Username string `json:"username"`
		Limit    int    `json:"limit"`
	}
	_ = json.Unmarshal(raw, &in)
	limit := in.Limit
	if limit <= 0 {
		limit = 6
	}
	if limit > 10 {
		limit = 10
	}
	postType := strings.TrimSpace(in.Type)
	switch postType {
	case "", "photo", "video", "text", "guide":
	default:
		return "", fmt.Errorf("不支持的动态类型：%s", postType)
	}

	posts, _, err := t.store.ListPosts(ctx, store.ListPostsQuery{
		ViewerID: t.user.ID,
		Type:     postType,
		City:     strings.TrimSpace(in.City),
		Username: strings.TrimPrefix(strings.TrimSpace(in.Username), "@"),
		Query:    strings.TrimSpace(in.Query),
		Limit:    limit,
	})
	if err != nil {
		return "", fmt.Errorf("查询动态失败: %w", err)
	}

	items := make([]map[string]any, 0, len(posts))
	for _, p := range posts {
		item := map[string]any{
			"id":         p.ID,
			"type":       p.Type,
			"title":      p.Title,
			"excerpt":    truncate(p.Content, 140),
			"city":       p.City,
			"tags":       p.Tags,
			"visibility": p.Visibility,
			"likes":      p.LikeCount,
			"comments":   p.CommentCount,
			"saves":      p.SaveCount,
			"createdAt":  p.CreatedAt,
			"isMine":     p.User != nil && p.User.ID == t.user.ID,
		}
		if p.User != nil {
			item["author"] = map[string]any{
				"username":    p.User.Username,
				"displayName": p.User.DisplayName,
			}
		}
		items = append(items, item)
	}
	return mustJSON(map[string]any{"items": items, "count": len(items)}), nil
}

func (t *toolbox) getPostDetail(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		PostID string `json:"postId"`
	}
	_ = json.Unmarshal(raw, &in)
	postID := strings.TrimSpace(in.PostID)
	if postID == "" {
		return "", fmt.Errorf("缺少 postId")
	}
	post, err := t.store.GetPost(ctx, postID, t.user.ID)
	if err != nil {
		return "", fmt.Errorf("读取动态失败: %w", err)
	}
	if post == nil {
		return "", fmt.Errorf("动态不存在或已删除")
	}
	isMine := post.User != nil && post.User.ID == t.user.ID
	if post.Visibility != "public" && !isMine {
		return "", fmt.Errorf("这是别人的私密动态，无权查看")
	}
	result := map[string]any{
		"id":         post.ID,
		"type":       post.Type,
		"title":      post.Title,
		"content":    truncate(post.Content, 1500),
		"city":       post.City,
		"tags":       post.Tags,
		"visibility": post.Visibility,
		"likes":      post.LikeCount,
		"comments":   post.CommentCount,
		"saves":      post.SaveCount,
		"mediaCount": len(post.Media),
		"createdAt":  post.CreatedAt,
		"isMine":     isMine,
		"canEdit":    isMine,
	}
	if post.User != nil {
		result["author"] = map[string]any{
			"username":    post.User.Username,
			"displayName": post.User.DisplayName,
		}
	}
	return mustJSON(result), nil
}

func (t *toolbox) searchUsers(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		Query string `json:"query"`
	}
	_ = json.Unmarshal(raw, &in)
	query := strings.TrimSpace(strings.TrimPrefix(in.Query, "@"))
	if query == "" {
		return "", fmt.Errorf("请输入要搜索的用户名或昵称")
	}
	users, err := t.store.SearchChatUsers(ctx, query, t.user.ID, 10)
	if err != nil {
		return "", fmt.Errorf("搜索用户失败: %w", err)
	}
	items := make([]map[string]any, 0, len(users))
	for _, u := range users {
		items = append(items, map[string]any{
			"username":    u.Username,
			"displayName": u.DisplayName,
			"bio":         u.Bio,
			"homeCity":    u.HomeCity,
		})
	}
	return mustJSON(map[string]any{"items": items, "count": len(items)}), nil
}

/* ------------------------------ 修改类工具 ------------------------------ */

func (t *toolbox) createPost(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		Title      string   `json:"title"`
		Content    string   `json:"content"`
		City       string   `json:"city"`
		Tags       []string `json:"tags"`
		Visibility string   `json:"visibility"`
	}
	if err := json.Unmarshal(raw, &in); err != nil {
		return "", fmt.Errorf("参数格式有误")
	}
	content := strings.TrimSpace(in.Content)
	if content == "" {
		return "", fmt.Errorf("正文不能为空")
	}
	if len([]rune(content)) > 3000 {
		return "", fmt.Errorf("正文最多 3000 字")
	}
	title := strings.TrimSpace(in.Title)
	if len([]rune(title)) > 80 {
		return "", fmt.Errorf("标题最多 80 字")
	}
	if title == "" {
		title = truncate(content, 24)
	}
	tags := cleanTags(in.Tags)
	if len(tags) > 8 {
		return "", fmt.Errorf("标签最多 8 个")
	}
	visibility := strings.TrimSpace(in.Visibility)
	if visibility == "" {
		visibility = "public"
	}
	if visibility != "public" && visibility != "private" {
		return "", fmt.Errorf("可见性只能是 public 或 private")
	}

	post, err := t.store.CreatePost(ctx, store.CreatePostInput{
		UserID:     t.user.ID,
		Type:       "text",
		Title:      title,
		Content:    content,
		City:       strings.TrimSpace(in.City),
		Metadata:   map[string]any{"source": "ai-assistant"},
		Tags:       tags,
		Visibility: visibility,
	})
	if err != nil {
		return "", fmt.Errorf("发布失败: %w", err)
	}
	return mustJSON(map[string]any{
		"status":     "created",
		"postId":     post.ID,
		"title":      post.Title,
		"visibility": post.Visibility,
		"createdAt":  post.CreatedAt,
		"url":        "/posts/" + post.ID,
	}), nil
}

func (t *toolbox) updatePost(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		PostID     string    `json:"postId"`
		Title      *string   `json:"title"`
		Content    *string   `json:"content"`
		City       *string   `json:"city"`
		Tags       *[]string `json:"tags"`
		Visibility *string   `json:"visibility"`
	}
	if err := json.Unmarshal(raw, &in); err != nil {
		return "", fmt.Errorf("参数格式有误")
	}
	postID := strings.TrimSpace(in.PostID)
	if postID == "" {
		return "", fmt.Errorf("缺少 postId")
	}
	post, err := t.store.GetPost(ctx, postID, t.user.ID)
	if err != nil {
		return "", fmt.Errorf("读取动态失败: %w", err)
	}
	if post == nil {
		return "", fmt.Errorf("动态不存在或已删除")
	}
	if post.User == nil || post.User.ID != t.user.ID {
		return "", fmt.Errorf("只能修改自己发布的动态，不能修改别人的动态")
	}

	title := post.Title
	content := post.Content
	city := post.City
	tags := post.Tags
	visibility := post.Visibility
	if in.Title != nil {
		title = strings.TrimSpace(*in.Title)
	}
	if in.Content != nil {
		content = strings.TrimSpace(*in.Content)
	}
	if in.City != nil {
		city = strings.TrimSpace(*in.City)
	}
	if in.Tags != nil {
		tags = cleanTags(*in.Tags)
	}
	if in.Visibility != nil {
		visibility = strings.TrimSpace(*in.Visibility)
	}

	if len([]rune(title)) > 80 || len([]rune(content)) > 3000 {
		return "", fmt.Errorf("标题或正文超出长度限制")
	}
	if post.Type == "text" && content == "" {
		return "", fmt.Errorf("随笔不能删空正文")
	}
	if len(tags) > 8 {
		return "", fmt.Errorf("标签最多 8 个")
	}
	if visibility != "public" && visibility != "private" {
		return "", fmt.Errorf("可见性只能是 public 或 private")
	}

	updated, err := t.store.UpdatePost(ctx, postID, t.user.ID, store.UpdatePostInput{
		Title: title, Content: content, City: city, LocationName: post.LocationName,
		Tags: tags, Visibility: visibility,
	})
	if err != nil {
		return "", fmt.Errorf("保存失败: %w", err)
	}
	if updated == nil {
		return "", fmt.Errorf("动态不存在或无权修改")
	}
	return mustJSON(map[string]any{
		"status":     "updated",
		"postId":     updated.ID,
		"title":      updated.Title,
		"visibility": updated.Visibility,
		"url":        "/posts/" + updated.ID,
	}), nil
}

func (t *toolbox) deletePost(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		PostID  string `json:"postId"`
		Confirm bool   `json:"confirm"`
	}
	_ = json.Unmarshal(raw, &in)
	postID := strings.TrimSpace(in.PostID)
	if postID == "" {
		return "", fmt.Errorf("缺少 postId")
	}
	post, err := t.store.GetPost(ctx, postID, t.user.ID)
	if err != nil {
		return "", fmt.Errorf("读取动态失败: %w", err)
	}
	if post == nil {
		return "", fmt.Errorf("动态不存在或已删除")
	}
	if post.User == nil || post.User.ID != t.user.ID {
		return "", fmt.Errorf("只能删除自己发布的动态，不能删除别人的动态")
	}
	if !in.Confirm {
		return mustJSON(map[string]any{
			"status":  "confirmation_required",
			"message": fmt.Sprintf("即将删除你的动态《%s》。请先向用户复述，收到明确同意后再以 confirm=true 重新调用。", post.Title),
			"postId":  post.ID,
			"title":   post.Title,
		}), nil
	}
	deleted, err := t.store.DeletePost(ctx, postID, t.user.ID)
	if err != nil {
		return "", fmt.Errorf("删除失败: %w", err)
	}
	if !deleted {
		return "", fmt.Errorf("动态不存在或无权删除")
	}
	return mustJSON(map[string]any{"status": "deleted", "postId": postID}), nil
}

func (t *toolbox) sendDirectMessage(ctx context.Context, raw json.RawMessage) (string, error) {
	var in struct {
		Username string `json:"username"`
		Body     string `json:"body"`
		Confirm  bool   `json:"confirm"`
	}
	_ = json.Unmarshal(raw, &in)
	username := strings.TrimSpace(strings.TrimPrefix(in.Username, "@"))
	body := strings.TrimSpace(in.Body)
	if username == "" {
		return "", fmt.Errorf("缺少收件人用户名")
	}
	if body == "" || len([]rune(body)) > 2000 {
		return "", fmt.Errorf("消息正文需为 1-2000 字")
	}

	peer, err := t.store.GetUserByUsername(ctx, username)
	if err != nil {
		return "", fmt.Errorf("查找用户失败: %w", err)
	}
	if peer == nil {
		return "", fmt.Errorf("用户 @%s 不存在", username)
	}
	if peer.ID == t.user.ID {
		return "", fmt.Errorf("不能给自己发私信")
	}
	if !in.Confirm {
		return mustJSON(map[string]any{
			"status":  "confirmation_required",
			"message": fmt.Sprintf("即将以你的身份给 @%s 发送：「%s」。请先向用户复述，收到明确同意后再以 confirm=true 重新调用。", peer.Username, truncate(body, 120)),
			"to":      peer.Username,
			"body":    body,
		}), nil
	}

	conv, err := t.store.EnsureDirectConversation(ctx, t.user.ID, peer.ID)
	if errors.Is(err, store.ErrChatSelf) {
		return "", fmt.Errorf("不能给自己发私信")
	}
	if errors.Is(err, store.ErrChatPeerMissing) {
		return "", fmt.Errorf("收件人不存在")
	}
	if err != nil {
		return "", fmt.Errorf("创建会话失败: %w", err)
	}

	msg, err := t.store.CreateMessage(ctx, store.CreateMessageInput{
		ConversationID: conv.ID,
		SenderID:       t.user.ID,
		Kind:           "text",
		Body:           body,
		Metadata:       map[string]any{"source": "ai-assistant"},
	})
	if err != nil {
		return "", fmt.Errorf("发送消息失败: %w", err)
	}
	if members, err := t.store.ConversationMemberIDs(ctx, conv.ID); err == nil {
		t.hub.BroadcastToUsers(members, realtime.Event{
			Type:           "message",
			ConversationID: conv.ID,
			Message:        msg,
		})
	}
	return mustJSON(map[string]any{
		"status":         "sent",
		"conversationId": conv.ID,
		"messageId":      msg.ID,
		"to":             peer.Username,
		"body":           body,
	}), nil
}

/* ------------------------------ 小工具 ------------------------------ */

func mustJSON(v any) string {
	raw, err := json.Marshal(v)
	if err != nil {
		return `{"error":"结果序列化失败"}`
	}
	return string(raw)
}

func truncate(s string, max int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= max {
		return string(r)
	}
	return string(r[:max]) + "…"
}

func cleanTags(tags []string) []string {
	out := make([]string, 0, len(tags))
	seen := map[string]bool{}
	for _, tag := range tags {
		tag = strings.TrimSpace(tag)
		if tag == "" || len([]rune(tag)) > 24 || seen[tag] {
			continue
		}
		seen[tag] = true
		out = append(out, tag)
	}
	return out
}
