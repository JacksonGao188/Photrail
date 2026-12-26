package server

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"photrail/internal/model"
)

type assistantChatRequest struct {
	ConversationID string `json:"conversationId"`
	Message        string `json:"message"`
}

// aiAssistantChat 只负责校验并把「用户消息 → 模型 → 工具 → 回复」入队。
// 真正的模型调用在 Redis 队列的 worker 中执行，完成后才把问答一起写入 PG。
func (s *Server) aiAssistantChat(c *gin.Context) {
	var req assistantChatRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "消息格式有误")
		return
	}
	message := strings.TrimSpace(req.Message)
	if message == "" {
		fail(c, http.StatusBadRequest, "bad_request", "消息不能为空")
		return
	}
	if len([]rune(message)) > 4000 {
		fail(c, http.StatusBadRequest, "bad_request", "单条消息请控制在 4000 字以内")
		return
	}

	ctx := c.Request.Context()
	userID := currentUserID(c)
	user, err := s.store.GetUserByID(ctx, userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取账号信息失败")
		return
	}
	if user == nil {
		fail(c, http.StatusUnauthorized, "unauthorized", "账号不存在")
		return
	}

	// 提前校验 Key 配置，避免用户排队后才发现模型没配置。
	engine, _, err := s.userAIEngine(ctx, userID)
	if errors.Is(err, errAINotConfigured) {
		fail(c, http.StatusPreconditionFailed, "ai_not_configured", "请先配置你自己的 AI API Key 再使用助手")
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取 AI 配置失败，请检查并重新保存")
		return
	}

	var conv *model.AIConversation
	created := false
	if id := strings.TrimSpace(req.ConversationID); id != "" {
		conv, err = s.store.GetAIConversation(ctx, id, userID)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "读取会话失败")
			return
		}
		if conv == nil {
			fail(c, http.StatusNotFound, "not_found", "会话不存在")
			return
		}
	} else {
		conv, err = s.store.CreateAIConversation(ctx, userID, conversationTitle(message))
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "创建会话失败")
			return
		}
		created = true
	}

	task, err := s.enqueueAssistantTask(ctx, userID, conv.ID, message)
	if err != nil {
		if created {
			_, _ = s.store.DeleteAIConversation(ctx, conv.ID, userID)
		}
		switch {
		case errors.Is(err, errAssistantQueueUnavailable):
			fail(c, http.StatusServiceUnavailable, "queue_unavailable", "任务队列暂不可用（需要 Redis），请稍后重试")
		case errors.Is(err, errAssistantConversationBusy):
			fail(c, http.StatusConflict, "conversation_busy", "这段对话正在处理上一条消息，请稍候")
		case errors.Is(err, errAssistantUserBusy):
			fail(c, http.StatusTooManyRequests, "user_busy",
				fmt.Sprintf("同时进行的对话任务已达上限（%d 个），请等待部分任务完成后再试", s.assistantUserLimit()))
		default:
			fail(c, http.StatusInternalServerError, "internal", "任务入队失败，请稍后重试")
		}
		return
	}

	c.JSON(http.StatusAccepted, gin.H{
		"task":         task,
		"conversation": conv,
		"provider":     engine.ProviderName(),
	})
}

// createAIAssistantConversation 显式新建一个空会话。
// 用户可以同时拥有多个会话，因此这里不做「只能有一个草稿」的限制。
func (s *Server) createAIAssistantConversation(c *gin.Context) {
	conv, err := s.store.CreateAIConversation(c.Request.Context(), currentUserID(c), "新对话")
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "创建会话失败")
		return
	}
	ok(c, gin.H{"conversation": conv})
}

// listAIAssistantTasks 返回当前用户所有排队中/执行中的任务，
// 前端刷新页面或切回助手时据此恢复「处理中」状态。
func (s *Server) listAIAssistantTasks(c *gin.Context) {
	items, err := s.listPendingAssistantTasks(c.Request.Context(), currentUserID(c))
	if errors.Is(err, errAssistantQueueUnavailable) {
		ok(c, gin.H{"items": []assistantTask{}})
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取进行中的任务失败")
		return
	}
	ok(c, gin.H{"items": items})
}

func (s *Server) getAIAssistantTask(c *gin.Context) {
	task, found, err := s.getAssistantTask(c.Request.Context(), currentUserID(c), c.Param("id"))
	if err != nil {
		// Redis 暂时不可用时不能返回 404：前端会把 404 当成「任务已结束」，
		// 从而停止轮询并漏掉这一轮的完成提醒。
		fail(c, http.StatusServiceUnavailable, "queue_unavailable", "任务状态暂不可用，请稍后重试")
		return
	}
	if !found {
		// Redis 中已没有任务，说明任务结束且结果已写入 PostgreSQL。
		fail(c, http.StatusNotFound, "task_finished", "任务已完成或不存在")
		return
	}
	ok(c, gin.H{"task": task})
}

func (s *Server) listAIAssistantConversations(c *gin.Context) {
	ctx := c.Request.Context()
	userID := currentUserID(c)
	items, err := s.store.ListAIConversations(ctx, userID, 50)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "加载会话列表失败")
		return
	}
	provider := ""
	if st, err := s.store.GetAIUserSettings(ctx, userID); err == nil && st != nil {
		provider = st.Provider
	}
	ok(c, gin.H{"items": items, "provider": provider})
}

func (s *Server) listAIAssistantMessages(c *gin.Context) {
	convID := c.Param("id")
	userID := currentUserID(c)
	conv, err := s.store.GetAIConversation(c.Request.Context(), convID, userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取会话失败")
		return
	}
	if conv == nil {
		fail(c, http.StatusNotFound, "not_found", "会话不存在")
		return
	}
	items, err := s.store.ListAIMessages(c.Request.Context(), convID, 100)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "加载消息失败")
		return
	}
	ok(c, gin.H{"items": items, "conversation": conv})
}

type assistantConversationPatch struct {
	Title  *string `json:"title"`
	Pinned *bool   `json:"pinned"`
}

// updateAIAssistantConversation 支持重命名与置顶/取消置顶。
// 两个字段都是可选的，可以一次只改一个。
func (s *Server) updateAIAssistantConversation(c *gin.Context) {
	var req assistantConversationPatch
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "请求格式有误")
		return
	}
	if req.Title == nil && req.Pinned == nil {
		fail(c, http.StatusBadRequest, "bad_request", "没有需要更新的内容")
		return
	}

	ctx := c.Request.Context()
	userID := currentUserID(c)
	convID := c.Param("id")

	if req.Title != nil {
		title := strings.TrimSpace(*req.Title)
		if title == "" {
			fail(c, http.StatusBadRequest, "bad_request", "标题不能为空")
			return
		}
		if len([]rune(title)) > 60 {
			fail(c, http.StatusBadRequest, "bad_request", "标题请控制在 60 字以内")
			return
		}
		updated, err := s.store.RenameAIConversation(ctx, convID, userID, title)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "重命名失败")
			return
		}
		if !updated {
			fail(c, http.StatusNotFound, "not_found", "会话不存在")
			return
		}
	}

	if req.Pinned != nil {
		updated, err := s.store.SetAIConversationPinned(ctx, convID, userID, *req.Pinned)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "更新置顶状态失败")
			return
		}
		if !updated {
			fail(c, http.StatusNotFound, "not_found", "会话不存在")
			return
		}
	}

	conv, err := s.store.GetAIConversation(ctx, convID, userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取会话失败")
		return
	}
	if conv == nil {
		fail(c, http.StatusNotFound, "not_found", "会话不存在")
		return
	}
	ok(c, gin.H{"conversation": conv})
}

// shareAIAssistantConversation 开启只读分享并返回分享路径。
// 重复调用是幂等的，拿到的是同一个链接。
func (s *Server) shareAIAssistantConversation(c *gin.Context) {
	token, found, err := s.store.EnableAIConversationShare(
		c.Request.Context(), c.Param("id"), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "开启分享失败")
		return
	}
	if !found {
		fail(c, http.StatusNotFound, "not_found", "会话不存在")
		return
	}
	ok(c, gin.H{"token": token, "path": "/assistant/share/" + token})
}

func (s *Server) unshareAIAssistantConversation(c *gin.Context) {
	found, err := s.store.DisableAIConversationShare(
		c.Request.Context(), c.Param("id"), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "停止分享失败")
		return
	}
	if !found {
		fail(c, http.StatusNotFound, "not_found", "会话不存在")
		return
	}
	ok(c, gin.H{"shared": false})
}

// getAIAssistantSharedConversation 是唯一不需要登录的助手接口：
// 只要持有分享 token 就能只读查看这段对话。
func (s *Server) getAIAssistantSharedConversation(c *gin.Context) {
	ctx := c.Request.Context()
	conv, err := s.store.GetAISharedConversation(ctx, c.Param("token"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取分享内容失败")
		return
	}
	if conv == nil {
		fail(c, http.StatusNotFound, "not_found", "分享链接不存在或已停止分享")
		return
	}
	items, err := s.store.ListAIMessages(ctx, conv.ID, 200)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "加载分享内容失败")
		return
	}
	// 作者随时可能停止分享，任何中间缓存都不能继续提供旧内容。
	c.Header("Cache-Control", "no-store")
	ok(c, gin.H{
		"conversation": gin.H{
			"title":     conv.Title,
			"createdAt": conv.CreatedAt,
			"updatedAt": conv.UpdatedAt,
		},
		"items": items,
	})
}

func (s *Server) deleteAIAssistantConversation(c *gin.Context) {
	ctx := c.Request.Context()
	userID := currentUserID(c)
	convID := c.Param("id")

	conv, err := s.store.GetAIConversation(ctx, convID, userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取会话失败")
		return
	}
	if conv == nil {
		fail(c, http.StatusNotFound, "not_found", "会话不存在")
		return
	}

	// 先中止/清理该会话在 Redis 里的任务，再删除 PG 记录。
	// ai_messages 通过外键 ON DELETE CASCADE 随会话一起删除。
	s.cancelAssistantConversationTasks(ctx, userID, convID)

	deleted, err := s.store.DeleteAIConversation(ctx, convID, userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "删除会话失败")
		return
	}
	if !deleted {
		fail(c, http.StatusNotFound, "not_found", "会话不存在")
		return
	}
	ok(c, gin.H{"deleted": true})
}

// historyContent 在助手消息后附上上一轮工具调用摘要，只用于模型上下文。
// 数据库里保存的正文不变，前端展示不会看到这段内容。
func historyContent(m model.AIMessage) string {
	rawCalls, ok := m.Metadata["toolCalls"].([]any)
	if !ok || len(rawCalls) == 0 {
		return m.Content
	}
	notes := make([]string, 0, len(rawCalls))
	for _, raw := range rawCalls {
		call, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		name, _ := call["name"].(string)
		if name == "" {
			continue
		}
		if errText, _ := call["error"].(string); errText != "" {
			notes = append(notes, fmt.Sprintf("- %s 失败：%s", name, clipRunes(errText, 200)))
			continue
		}
		if out, _ := call["output"].(string); out != "" {
			notes = append(notes, fmt.Sprintf("- %s 返回：%s", name, clipRunes(out, 500)))
		}
	}
	if len(notes) == 0 {
		return m.Content
	}
	return m.Content + "\n\n[上一轮工具调用记录，仅供你参考，不要直接展示给用户]\n" +
		strings.Join(notes, "\n")
}

func clipRunes(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max]) + "…"
}

// conversationTitle 取消息首行作为会话标题。
// 这里不再截断：用户 hover 会话标题时需要看到完整内容，
// 展示层的省略 / 滚动交给前端处理。
func conversationTitle(message string) string {
	line := strings.TrimSpace(strings.SplitN(message, "\n", 2)[0])
	line = strings.TrimSpace(strings.TrimLeft(line, "#>-* "))
	if line == "" {
		return "新对话"
	}
	return line
}
