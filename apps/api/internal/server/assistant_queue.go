package server

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"sort"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"

	"photrail/internal/ai"
	"photrail/internal/assistant"
	"photrail/internal/model"
	"photrail/internal/realtime"
)

/*
AI 助手任务队列（Redis）

流程：
  POST /ai/assistant/chat
    -> 校验登录、模型配置、会话归属
    -> 任务写入 Redis（List + 状态键），立即返回 taskId
    -> worker 消费任务，执行模型与工具调用
    -> 成功/失败后把「用户提问 + 助手回复」一次性写入 PostgreSQL
    -> 删除 Redis 中的任务、待处理集合与会话占用锁

Redis 里只保存排队中/执行中的任务，任务结束后数据全部删除；历史消息只在 PG。
*/

const (
	assistantQueueKey      = "photrail:ai:assistant:queue"
	assistantProcessingKey = "photrail:ai:assistant:processing"
	assistantTaskPrefix    = "photrail:ai:assistant:task:"
	assistantActivePrefix  = "photrail:ai:assistant:active:"
	assistantPendingPrefix = "photrail:ai:assistant:pending:"
	assistantLeasePrefix   = "photrail:ai:assistant:lease:"
	assistantRecoverPrefix = "photrail:ai:assistant:recover:"
	// 跨实例完成事件：每个 pod 订阅后推给本机 WebSocket 连接。
	assistantEventsChannel = "photrail:ai:assistant:events"

	assistantTaskTTL = 24 * time.Hour
	// 会话占用锁的 TTL 要覆盖「排队 + 执行」的最坏耗时。锁的作用是保证同一个
	// 会话里的问答严格串行；如果排队超过 TTL 锁会提前失效，同一会话可能被并发
	// 执行导致消息顺序错乱。任务正常结束时会主动删除锁，所以放长一些更安全。
	assistantActiveTTL  = 30 * time.Minute
	assistantRunTimeout = 180 * time.Second

	// 执行租约：worker 处理任务期间持续续租，进程崩溃后租约自然过期，
	// 其他 pod 的恢复循环才能安全地把任务重新入队。
	assistantLeaseTTL     = 2 * time.Minute
	assistantLeaseRefresh = 30 * time.Second
	// 恢复扫描间隔与「重新入队」互斥锁，避免多个 pod 同时恢复同一条任务。
	assistantRecoveryEvery  = 20 * time.Second
	assistantRecoverLockTTL = 60 * time.Second

	assistantStatusQueued  = "queued"
	assistantStatusRunning = "running"

	assistantDefaultWorkers         = 32
	assistantDefaultUserConcurrency = 10
	assistantMaxWorkers             = 256
)

var (
	errAssistantQueueUnavailable = errors.New("assistant queue unavailable")
	errAssistantConversationBusy = errors.New("assistant conversation busy")
	errAssistantUserBusy         = errors.New("assistant user concurrency limit reached")
)

var (
	// 租约续期与释放都要求 token 匹配，避免误删/误续其他 pod 的租约。
	assistantLeaseRefreshScript = redis.NewScript(`
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("PEXPIRE", KEYS[1], ARGV[2])
end
return 0`)
	assistantLeaseReleaseScript = redis.NewScript(`
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0`)

	// 入队脚本：原子地清理 pending 集合里的僵尸任务、检查单用户并发上限并写入
	// 任务键 + 队列，避免并发请求同时通过检查而超限。
	// KEYS: pending / task / queue
	// ARGV: limit / taskID / raw / ttlMs / taskKeyPrefix
	assistantEnqueueScript = redis.NewScript(`
local ids = redis.call("SMEMBERS", KEYS[1])
local live = 0
for i = 1, #ids do
  if redis.call("EXISTS", ARGV[5] .. ids[i]) == 1 then
    live = live + 1
  else
    redis.call("SREM", KEYS[1], ids[i])
  end
end
if live >= tonumber(ARGV[1]) then
  return -1
end
redis.call("SET", KEYS[2], ARGV[3], "PX", ARGV[4])
redis.call("SADD", KEYS[1], ARGV[2])
redis.call("PEXPIRE", KEYS[1], ARGV[4])
redis.call("LPUSH", KEYS[3], ARGV[3])
return live`)
)

// assistantEvent 是通过 Redis Pub/Sub 广播给所有 pod 的完成事件。
type assistantEvent struct {
	Type           string `json:"type"`
	UserID         string `json:"userId"`
	ConversationID string `json:"conversationId"`
	TaskID         string `json:"taskId"`
}

// assistantTask 是队列中的一条问答任务。Message 在任务完成前不会写入 PG。
type assistantTask struct {
	ID             string    `json:"id"`
	UserID         string    `json:"userId"`
	ConversationID string    `json:"conversationId"`
	Message        string    `json:"message"`
	Status         string    `json:"status"`
	CreatedAt      time.Time `json:"createdAt"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

func assistantTaskKey(id string) string    { return assistantTaskPrefix + id }
func assistantActiveKey(id string) string  { return assistantActivePrefix + id }
func assistantLeaseKey(id string) string   { return assistantLeasePrefix + id }
func assistantRecoverKey(id string) string { return assistantRecoverPrefix + id }
func assistantPendingKey(userID string) string {
	return assistantPendingPrefix + userID
}

func (s *Server) assistantWorkerCount() int {
	n := s.cfg.AssistantWorkers
	if n <= 0 {
		n = assistantDefaultWorkers
	}
	if n > assistantMaxWorkers {
		n = assistantMaxWorkers
	}
	return n
}

func (s *Server) assistantUserLimit() int {
	n := s.cfg.AssistantUserConcurrency
	if n <= 0 {
		n = assistantDefaultUserConcurrency
	}
	return n
}

// StartAssistantQueue 拉起 worker、完成事件订阅与租约恢复循环。
// 多 pod 部署时每个实例都会运行同一套逻辑，通过 Redis 共享队列与事件。
func (s *Server) StartAssistantQueue(ctx context.Context) {
	rd := s.cache.Redis()
	if rd == nil {
		log.Printf("[assistant] Redis 未启用，AI 助手任务队列不可用")
		return
	}
	s.startAssistantEventSubscriber(ctx)
	go s.assistantRecoveryLoop(ctx)

	workers := s.assistantWorkerCount()
	for i := 0; i < workers; i++ {
		go s.assistantWorker(ctx)
	}
	log.Printf("[assistant] 任务队列已启动（%d workers，单用户并发上限 %d）",
		workers, s.assistantUserLimit())
}

// startAssistantEventSubscriber 订阅跨实例完成事件。任务可能由任意一个 pod
// 执行，而用户的 WebSocket 连接只挂在其中一个 pod 上，所以完成事件先经
// Redis Pub/Sub 广播，再由每个 pod 推给本机连接。
func (s *Server) startAssistantEventSubscriber(ctx context.Context) {
	rd := s.cache.Redis()
	if rd == nil {
		return
	}
	sub := rd.Subscribe(ctx, assistantEventsChannel)
	go func() {
		defer sub.Close()
		ch := sub.Channel()
		for {
			select {
			case <-ctx.Done():
				return
			case msg, ok := <-ch:
				if !ok {
					return
				}
				var ev assistantEvent
				if json.Unmarshal([]byte(msg.Payload), &ev) != nil || ev.Type == "" || ev.UserID == "" {
					continue
				}
				s.hub.BroadcastToUsers([]string{ev.UserID}, realtime.Event{
					Type:           ev.Type,
					UserID:         ev.UserID,
					ConversationID: ev.ConversationID,
					TaskID:         ev.TaskID,
				})
			}
		}
	}()
}

// publishAssistantDone 广播任务完成事件。发布失败时退化为本机推送，
// 至少让连在当前 pod 上的用户收到通知。
func (s *Server) publishAssistantDone(userID, conversationID, taskID string) {
	ev := assistantEvent{
		Type:           "assistant_done",
		UserID:         userID,
		ConversationID: conversationID,
		TaskID:         taskID,
	}
	data, err := json.Marshal(ev)
	if err == nil {
		if rd := s.cache.Redis(); rd != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			err = rd.Publish(ctx, assistantEventsChannel, data).Err()
			cancel()
			if err == nil {
				return
			}
		}
	}
	log.Printf("[assistant] 发布完成事件失败，回退本机推送: %v", err)
	s.hub.BroadcastToUsers([]string{userID}, realtime.Event{
		Type:           ev.Type,
		UserID:         userID,
		ConversationID: conversationID,
		TaskID:         taskID,
	})
}

func (s *Server) startAssistantLeaseHeartbeat(taskID, token string) func() {
	rd := s.cache.Redis()
	if rd == nil {
		return func() {}
	}
	stop := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(assistantLeaseRefresh)
		defer ticker.Stop()
		for {
			select {
			case <-stop:
				return
			case <-ticker.C:
				ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
				_, err := assistantLeaseRefreshScript.Run(ctx, rd,
					[]string{assistantLeaseKey(taskID)}, token, assistantLeaseTTL.Milliseconds()).Result()
				cancel()
				if err != nil {
					log.Printf("[assistant] 续租失败: %v", err)
				}
			}
		}
	}()
	return func() {
		close(stop)
		<-done
	}
}

// ownsAssistantLease 写库前确认自己仍是租约持有者。租约因 Redis 抖动过期、
// 任务已被其他实例接手时，当前实例的结果应当丢弃，避免重复写入。
func (s *Server) ownsAssistantLease(taskID, token string) bool {
	rd := s.cache.Redis()
	if rd == nil {
		return true
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	current, err := rd.Get(ctx, assistantLeaseKey(taskID)).Result()
	if errors.Is(err, redis.Nil) {
		return false
	}
	if err != nil {
		// Redis 暂时不可用时宁可继续写入，避免完成的结果丢失。
		return true
	}
	return current == token
}

func (s *Server) releaseAssistantLease(taskID, token string) {
	rd := s.cache.Redis()
	if rd == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if _, err := assistantLeaseReleaseScript.Run(ctx, rd,
		[]string{assistantLeaseKey(taskID)}, token).Result(); err != nil {
		log.Printf("[assistant] 释放租约失败: %v", err)
	}
}

// assistantRecoveryLoop 周期性扫描 processing 列表，把「租约已过期」的任务重新入队。
// 租约仍有效的任务属于其他存活 pod，不能动；这样重启或扩容都不会误抢任务。
func (s *Server) assistantRecoveryLoop(ctx context.Context) {
	s.recoverAssistantQueue(ctx)
	ticker := time.NewTicker(assistantRecoveryEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.recoverAssistantQueue(ctx)
		}
	}
}

func (s *Server) recoverAssistantQueue(ctx context.Context) {
	rd := s.cache.Redis()
	items, err := rd.LRange(ctx, assistantProcessingKey, 0, -1).Result()
	if err != nil {
		log.Printf("[assistant] 扫描 processing 列表失败: %v", err)
		return
	}
	for _, raw := range items {
		var task assistantTask
		if json.Unmarshal([]byte(raw), &task) != nil {
			// 数据损坏，清理掉，避免反复扫描。
			rd.LRem(ctx, assistantProcessingKey, 1, raw)
			continue
		}

		// 任务键已删除：会话被删或任务被取消，直接清掉 processing 残留。
		exists, err := rd.Exists(ctx, assistantTaskKey(task.ID)).Result()
		if err != nil {
			continue
		}
		if exists == 0 {
			rd.LRem(ctx, assistantProcessingKey, 1, raw)
			continue
		}

		// 租约还在：说明另一个 pod 正在执行，不能重复入队。
		leased, err := rd.Exists(ctx, assistantLeaseKey(task.ID)).Result()
		if err != nil || leased > 0 {
			continue
		}

		// 多个 pod 可能同时扫到同一条，抢到恢复锁的实例负责重新入队。
		claimed, err := rd.SetNX(ctx, assistantRecoverKey(task.ID), "1", assistantRecoverLockTTL).Result()
		if err != nil || !claimed {
			continue
		}
		rd.LPush(ctx, assistantQueueKey, raw)
		rd.LRem(ctx, assistantProcessingKey, 1, raw)
		log.Printf("[assistant] 租约过期，任务已重新入队: %s", task.ID)
	}
}

func (s *Server) assistantWorker(ctx context.Context) {
	rd := s.cache.Redis()
	for {
		raw, err := rd.BRPopLPush(ctx, assistantQueueKey, assistantProcessingKey, 5*time.Second).Bytes()
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			if !errors.Is(err, redis.Nil) {
				log.Printf("[assistant] 读取队列失败: %v", err)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Second):
			}
			continue
		}

		requeue := s.runAssistantTaskSafe(ctx, string(raw))
		bg := context.Background()
		rd.LRem(bg, assistantProcessingKey, 1, raw)
		if requeue {
			if ctx.Err() == nil {
				time.Sleep(500 * time.Millisecond)
			}
			rd.LPush(bg, assistantQueueKey, raw)
		}
	}
}

func (s *Server) runAssistantTaskSafe(ctx context.Context, raw string) (requeue bool) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[assistant] 任务执行 panic，已隔离: %v", r)
			requeue = true
		}
	}()
	return s.runAssistantTask(ctx, raw)
}

// runAssistantTask 执行一条任务。返回 true 表示任务需要重新入队（例如服务正在关闭）。
func (s *Server) runAssistantTask(ctx context.Context, raw string) (requeue bool) {
	var task assistantTask
	if err := json.Unmarshal([]byte(raw), &task); err != nil {
		log.Printf("[assistant] 任务数据损坏，已丢弃: %v", err)
		return false
	}

	rd := s.cache.Redis()
	if rd == nil {
		return false
	}

	// 多实例下同一条任务可能被重复投递。先抢执行租约，只有拿到租约的实例
	// 才真正调用模型，避免工具被重复执行（例如重复发帖）。
	leaseToken := uuid.NewString()
	acquired, leaseErr := rd.SetNX(ctx, assistantLeaseKey(task.ID), leaseToken, assistantLeaseTTL).Result()
	if leaseErr != nil {
		log.Printf("[assistant] 获取执行租约失败: %v", leaseErr)
		return true
	}
	if !acquired {
		// 其他实例正在执行，这一份直接丢弃。
		return false
	}
	defer s.releaseAssistantLease(task.ID, leaseToken)
	stopHeartbeat := s.startAssistantLeaseHeartbeat(task.ID, leaseToken)
	defer stopHeartbeat()

	// 任务状态键不存在说明已被删除会话或主动取消，不再执行。
	// 读取失败（Redis 抖动）时不能丢任务，交给外层重新入队。
	readCtx, readCancel := context.WithTimeout(context.Background(), 3*time.Second)
	currentRaw, readErr := rd.Get(readCtx, assistantTaskKey(task.ID)).Bytes()
	readCancel()
	if errors.Is(readErr, redis.Nil) {
		return false
	}
	if readErr != nil {
		return true
	}
	var current assistantTask
	if json.Unmarshal(currentRaw, &current) != nil || current.UserID != task.UserID {
		return false
	}

	task.Status = assistantStatusRunning
	task.UpdatedAt = time.Now().UTC()
	if data, err := json.Marshal(task); err == nil {
		rd.Set(ctx, assistantTaskKey(task.ID), data, assistantTaskTTL)
	}

	cleanup := true
	completed := false
	defer func() {
		if cleanup {
			cleanCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			s.cleanupAssistantTask(cleanCtx, task)
			cancel()
		}
		// 先清 Redis 再发完成事件：前端收到推送后会立刻拉取最新消息，
		// 如果任务键还在，可能被误判为「仍在执行」而错过这次完成。
		if completed {
			s.publishAssistantDone(task.UserID, task.ConversationID, task.ID)
		}
	}()

	conv, err := s.store.GetAIConversation(ctx, task.ConversationID, task.UserID)
	if err != nil {
		log.Printf("[assistant] 读取会话失败: %v", err)
		cleanup = false
		return true
	}
	if conv == nil {
		// 会话在排队期间被删除。
		return false
	}

	user, err := s.store.GetUserByID(ctx, task.UserID)
	if err != nil || user == nil {
		log.Printf("[assistant] 读取用户失败: %v", err)
		return false
	}

	engine, _, err := s.userAIEngine(ctx, task.UserID)
	if err != nil {
		if ctx.Err() != nil {
			cleanup = false
			return true
		}
		if !s.ownsAssistantLease(task.ID, leaseToken) {
			cleanup = false
			return false
		}
		reply := "抱歉，你的 AI 配置暂时不可用，请重新保存模型配置后再试。"
		s.saveAssistantTurn(conv, task.UserID, task.Message, reply, map[string]any{"error": reply})
		completed = true
		return false
	}

	previous, err := s.store.ListAIMessages(ctx, conv.ID, 24)
	if err != nil {
		log.Printf("[assistant] 读取历史消息失败: %v", err)
		cleanup = false
		return true
	}
	history := make([]ai.ChatMessage, 0, len(previous)+1)
	for _, m := range previous {
		if m.Role != "user" && m.Role != "assistant" {
			continue
		}
		history = append(history, ai.ChatMessage{Role: m.Role, Content: historyContent(m)})
	}
	history = append(history, ai.ChatMessage{Role: "user", Content: task.Message})

	runCtx, runCancel := context.WithTimeout(ctx, assistantRunTimeout)
	s.trackAssistantCancel(task.ID, runCancel)
	outcome, chatErr := assistant.New(engine, s.store, s.hub).Chat(runCtx, user, history)
	s.untrackAssistantCancel(task.ID)
	runCancel()

	if chatErr != nil {
		if ctx.Err() != nil {
			// 服务关闭：不写入错误消息，任务放回队列，下次启动继续。
			cleanup = false
			return true
		}
		if !s.assistantTaskActive(task) {
			// 会话被删除或任务被取消。
			return false
		}
		if !s.ownsAssistantLease(task.ID, leaseToken) {
			// 租约已丢失，任务会被其他实例重新执行，这里不再写入。
			cleanup = false
			return false
		}
		reply := assistantFailureReply(chatErr)
		s.saveAssistantTurn(conv, task.UserID, task.Message, reply, map[string]any{"error": reply})
		completed = true
		return false
	}

	if !s.assistantTaskActive(task) {
		// 模型执行期间用户删除了会话：结果直接丢弃。
		return false
	}
	if !s.ownsAssistantLease(task.ID, leaseToken) {
		// 租约已丢失，任务会被其他实例重新执行，这里不再写入。
		cleanup = false
		return false
	}

	metadata := map[string]any{"provider": outcome.Provider}
	if len(outcome.ToolCalls) > 0 {
		metadata["toolCalls"] = outcome.ToolCalls
	}
	s.saveAssistantTurn(conv, task.UserID, task.Message, outcome.Reply, metadata)
	completed = true
	return false
}

func (s *Server) saveAssistantTurn(
	conv *model.AIConversation,
	userID, userContent, assistantContent string,
	metadata map[string]any,
) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	// 写库前再确认一次会话仍然存在，避免删除会话后又被并发任务写回消息。
	// 查询本身出错时仍继续写入：ai_messages 的外键会拦住已删除的会话。
	latest, lookupErr := s.store.GetAIConversation(ctx, conv.ID, userID)
	if lookupErr == nil && latest == nil {
		return
	}
	if lookupErr != nil {
		log.Printf("[assistant] 写库前读取会话失败，继续尝试写入: %v", lookupErr)
	}

	// 模型调用已经完成，这里再失败就不能让整轮问答凭空消失，
	// 所以对写库做几次短重试（AppendAIChatTurn 是事务，重试不会写半条）。
	var saveErr error
	for attempt := 1; attempt <= 3; attempt++ {
		if _, _, saveErr = s.store.AppendAIChatTurn(ctx, conv.ID, userContent, assistantContent, metadata); saveErr == nil {
			break
		}
		log.Printf("[assistant] 保存对话失败（第 %d 次）: %v", attempt, saveErr)
		select {
		case <-ctx.Done():
			return
		case <-time.After(300 * time.Millisecond):
		}
	}
	if saveErr != nil {
		log.Printf("[assistant] 对话最终保存失败，本轮结果丢失: %v", saveErr)
		return
	}
	if conv.Title == "" || conv.Title == "新对话" {
		_ = s.store.TouchAIConversation(ctx, conv.ID, conversationTitle(userContent))
	}
}

func assistantFailureReply(err error) string {
	if errors.Is(err, context.DeadlineExceeded) {
		return "抱歉，这次任务处理超时了。可以把需求拆成更小的步骤再试一次。"
	}
	if errors.Is(err, context.Canceled) {
		return "这次任务已取消。"
	}
	return "抱歉，这次请求没有完成，请稍后重试。"
}

// readAssistantTask 读取任务状态。
// found=false 且 err=nil 表示任务已经结束（状态键被删除）；
// err!=nil 表示 Redis 暂时不可用，调用方应重试，不能当作任务结束。
func (s *Server) readAssistantTask(ctx context.Context, id string) (assistantTask, bool, error) {
	var task assistantTask
	rd := s.cache.Redis()
	if rd == nil {
		return task, false, errAssistantQueueUnavailable
	}
	raw, err := rd.Get(ctx, assistantTaskKey(id)).Bytes()
	if errors.Is(err, redis.Nil) {
		return task, false, nil
	}
	if err != nil {
		return task, false, err
	}
	if json.Unmarshal(raw, &task) != nil {
		// 数据损坏：按已结束处理，避免反复读取同一个坏键。
		return task, false, nil
	}
	return task, true, nil
}

func (s *Server) assistantTaskActive(task assistantTask) bool {
	rd := s.cache.Redis()
	if rd == nil {
		return true
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	raw, err := rd.Get(ctx, assistantTaskKey(task.ID)).Bytes()
	if errors.Is(err, redis.Nil) {
		// 状态键被删除：会话被删或任务被取消。
		return false
	}
	if err != nil {
		// Redis 暂时不可用时宁可继续落库，避免完成的结果丢失。
		return true
	}
	var current assistantTask
	if json.Unmarshal(raw, &current) != nil {
		return false
	}
	return current.UserID == task.UserID
}

func (s *Server) cleanupAssistantTask(ctx context.Context, task assistantTask) {
	rd := s.cache.Redis()
	if rd == nil {
		return
	}
	rd.Del(ctx, assistantTaskKey(task.ID))
	rd.SRem(ctx, assistantPendingKey(task.UserID), task.ID)
	if current, err := rd.Get(ctx, assistantActiveKey(task.ConversationID)).Result(); err == nil && current == task.ID {
		rd.Del(ctx, assistantActiveKey(task.ConversationID))
	}
}

func (s *Server) trackAssistantCancel(id string, cancel context.CancelFunc) {
	s.assistantCancelMu.Lock()
	s.assistantCancels[id] = cancel
	s.assistantCancelMu.Unlock()
}

func (s *Server) untrackAssistantCancel(id string) {
	s.assistantCancelMu.Lock()
	delete(s.assistantCancels, id)
	s.assistantCancelMu.Unlock()
}

// enqueueAssistantTask 校验同一会话是否已有任务，然后写入 Redis。
func (s *Server) enqueueAssistantTask(ctx context.Context, userID, conversationID, message string) (*assistantTask, error) {
	rd := s.cache.Redis()
	if rd == nil {
		return nil, errAssistantQueueUnavailable
	}

	activeKey := assistantActiveKey(conversationID)
	// 清理指向上一个已结束任务的过期锁。
	if old, err := rd.Get(ctx, activeKey).Result(); err == nil && old != "" {
		if n, _ := rd.Exists(ctx, assistantTaskKey(old)).Result(); n == 0 {
			rd.Del(ctx, activeKey)
		}
	}

	now := time.Now().UTC()
	task := assistantTask{
		ID:             uuid.NewString(),
		UserID:         userID,
		ConversationID: conversationID,
		Message:        message,
		Status:         assistantStatusQueued,
		CreatedAt:      now,
		UpdatedAt:      now,
	}

	locked, err := rd.SetNX(ctx, activeKey, task.ID, assistantActiveTTL).Result()
	if err != nil {
		return nil, err
	}
	if !locked {
		return nil, errAssistantConversationBusy
	}

	raw, err := json.Marshal(task)
	if err != nil {
		rd.Del(ctx, activeKey)
		return nil, err
	}

	// 单用户并发上限与入队在同一段 Lua 里判断，保证并发请求也不会超限。
	res, err := assistantEnqueueScript.Run(ctx, rd,
		[]string{assistantPendingKey(userID), assistantTaskKey(task.ID), assistantQueueKey},
		s.assistantUserLimit(), task.ID, raw, assistantTaskTTL.Milliseconds(), assistantTaskPrefix).Int64()
	if err != nil {
		rd.Del(ctx, activeKey)
		return nil, err
	}
	if res < 0 {
		rd.Del(ctx, activeKey)
		return nil, errAssistantUserBusy
	}
	return &task, nil
}

func (s *Server) listPendingAssistantTasks(ctx context.Context, userID string) ([]assistantTask, error) {
	rd := s.cache.Redis()
	if rd == nil {
		return nil, errAssistantQueueUnavailable
	}
	ids, err := rd.SMembers(ctx, assistantPendingKey(userID)).Result()
	if err != nil {
		return nil, err
	}
	items := make([]assistantTask, 0, len(ids))
	for _, id := range ids {
		task, ok, err := s.readAssistantTask(ctx, id)
		if err != nil {
			// Redis 抖动：保留待处理记录，等下一次刷新再读。
			continue
		}
		if !ok {
			rd.SRem(ctx, assistantPendingKey(userID), id)
			continue
		}
		if task.UserID != userID {
			continue
		}
		items = append(items, task)
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt.Before(items[j].CreatedAt) })
	return items, nil
}

func (s *Server) getAssistantTask(ctx context.Context, userID, taskID string) (*assistantTask, bool, error) {
	task, ok, err := s.readAssistantTask(ctx, taskID)
	if err != nil {
		return nil, false, err
	}
	if !ok || task.UserID != userID {
		return nil, false, nil
	}
	return &task, true, nil
}

// cancelAssistantConversationTasks 删除会话时调用：终止正在执行的任务，
// 并清掉 Redis 中该会话的任务状态与队列索引。
func (s *Server) cancelAssistantConversationTasks(ctx context.Context, userID, conversationID string) {
	rd := s.cache.Redis()
	if rd == nil {
		return
	}
	cancel := func(taskID string) {
		s.assistantCancelMu.Lock()
		fn := s.assistantCancels[taskID]
		s.assistantCancelMu.Unlock()
		if fn != nil {
			fn()
		}
	}
	remove := func(task assistantTask) {
		cancel(task.ID)
		rd.Del(ctx, assistantTaskKey(task.ID))
		rd.SRem(ctx, assistantPendingKey(userID), task.ID)
	}

	if taskID, err := rd.Get(ctx, assistantActiveKey(conversationID)).Result(); err == nil && taskID != "" {
		if task, ok, readErr := s.readAssistantTask(ctx, taskID); readErr == nil && ok && task.UserID == userID {
			remove(task)
		}
	}
	rd.Del(ctx, assistantActiveKey(conversationID))

	// 兜底：pending 集合里可能还有同一会话的任务（例如占用锁已过期）。
	if ids, err := rd.SMembers(ctx, assistantPendingKey(userID)).Result(); err == nil {
		for _, id := range ids {
			if task, ok, readErr := s.readAssistantTask(ctx, id); readErr == nil && ok && task.ConversationID == conversationID {
				remove(task)
			}
		}
	}
}
