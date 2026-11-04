// Package realtime 维护登录用户的 WebSocket 连接，并把聊天事件实时推送给相关用户。
// 消息写入仍然走 HTTP（校验、落库、附件处理更简单），WebSocket 负责推送与输入状态。
package realtime

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"golang.org/x/net/websocket"
)

type Event struct {
	Type           string   `json:"type"`
	ConversationID string   `json:"conversationId,omitempty"`
	UserID         string   `json:"userId,omitempty"`
	Username       string   `json:"username,omitempty"`
	Message        any      `json:"message,omitempty"`
	MessageID      string   `json:"messageId,omitempty"`
	TaskID         string   `json:"taskId,omitempty"`
	Conversation   any      `json:"conversation,omitempty"`
	ReadAt         string   `json:"readAt,omitempty"`
	Online         bool     `json:"online,omitempty"`
	UserIDs        []string `json:"userIds,omitempty"`
}

type ClientMessage struct {
	Type           string `json:"type"`
	ConversationID string `json:"conversationId"`
}

type Hub struct {
	mu              sync.RWMutex
	clients         map[string]map[*client]struct{}
	OnClientMessage func(userID, username string, msg ClientMessage)
}

type client struct {
	hub       *Hub
	conn      *websocket.Conn
	userID    string
	username  string
	send      chan []byte
	done      chan struct{}
	closeOnce sync.Once
	lastTyped time.Time
}

const (
	maxConnectionsPerUser = 8
	sendBuffer            = 128
	readIdleTimeout       = 90 * time.Second
	writeTimeout          = 10 * time.Second
)

func NewHub() *Hub {
	return &Hub{clients: map[string]map[*client]struct{}{}}
}

// ServeHTTP 完成 WebSocket 握手并阻塞至连接关闭。调用前必须先完成 token 校验。
func (h *Hub) ServeHTTP(w http.ResponseWriter, r *http.Request, userID, username string) {
	websocket.Handler(func(conn *websocket.Conn) {
		c := &client{
			hub:      h,
			conn:     conn,
			userID:   userID,
			username: username,
			send:     make(chan []byte, sendBuffer),
			done:     make(chan struct{}),
		}
		if !h.register(c) {
			_ = conn.Close()
			return
		}
		go c.writeLoop()
		c.readLoop()
		h.unregister(c)
		c.close()
	}).ServeHTTP(w, r)
}

func (h *Hub) register(c *client) bool {
	h.mu.Lock()
	set := h.clients[c.userID]
	if set == nil {
		set = map[*client]struct{}{}
		h.clients[c.userID] = set
	}
	if len(set) >= maxConnectionsPerUser {
		h.mu.Unlock()
		return false
	}
	set[c] = struct{}{}
	first := len(set) == 1
	h.mu.Unlock()

	if first {
		h.broadcastAll(Event{Type: "presence", UserID: c.userID, Username: c.username, Online: true})
	}
	c.enqueueJSON(Event{Type: "ready", UserIDs: h.OnlineIDs()})
	return true
}

func (h *Hub) unregister(c *client) {
	h.mu.Lock()
	set := h.clients[c.userID]
	if set != nil {
		delete(set, c)
	}
	last := set != nil && len(set) == 0
	if last {
		delete(h.clients, c.userID)
	}
	h.mu.Unlock()

	if last {
		h.broadcastAll(Event{Type: "presence", UserID: c.userID, Username: c.username, Online: false})
	}
}

func (h *Hub) OnlineIDs() []string {
	h.mu.RLock()
	defer h.mu.RUnlock()
	ids := make([]string, 0, len(h.clients))
	for id := range h.clients {
		ids = append(ids, id)
	}
	return ids
}

func (h *Hub) IsOnline(userID string) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[userID]) > 0
}

// BroadcastToUsers 把同一事件发送给指定用户的所有在线连接。
func (h *Hub) BroadcastToUsers(userIDs []string, ev Event) {
	data, err := json.Marshal(ev)
	if err != nil {
		return
	}
	seen := map[string]bool{}
	h.mu.RLock()
	defer h.mu.RUnlock()
	for _, id := range userIDs {
		if seen[id] {
			continue
		}
		seen[id] = true
		for c := range h.clients[id] {
			c.enqueue(data)
		}
	}
}

func (h *Hub) broadcastAll(ev Event) {
	data, err := json.Marshal(ev)
	if err != nil {
		return
	}
	h.mu.RLock()
	defer h.mu.RUnlock()
	for _, set := range h.clients {
		for c := range set {
			c.enqueue(data)
		}
	}
}

func (c *client) enqueueJSON(ev Event) {
	data, err := json.Marshal(ev)
	if err != nil {
		return
	}
	c.enqueue(data)
}

func (c *client) enqueue(data []byte) {
	select {
	case c.send <- data:
	case <-c.done:
	default:
		// 慢客户端：直接断开，让它重连后通过 HTTP 补齐消息。
		c.close()
	}
}

func (c *client) close() {
	c.closeOnce.Do(func() {
		close(c.done)
		_ = c.conn.Close()
	})
}

func (c *client) writeLoop() {
	for {
		select {
		case <-c.done:
			return
		case data := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeTimeout))
			if err := websocket.Message.Send(c.conn, string(data)); err != nil {
				c.close()
				return
			}
		}
	}
}

func (c *client) readLoop() {
	for {
		_ = c.conn.SetReadDeadline(time.Now().Add(readIdleTimeout))
		var raw string
		if err := websocket.Message.Receive(c.conn, &raw); err != nil {
			return
		}
		var msg ClientMessage
		if err := json.Unmarshal([]byte(raw), &msg); err != nil {
			continue
		}
		switch msg.Type {
		case "ping":
			c.enqueueJSON(Event{Type: "pong"})
		case "typing":
			if time.Since(c.lastTyped) < time.Second {
				continue
			}
			c.lastTyped = time.Now()
			if c.hub.OnClientMessage != nil {
				c.hub.OnClientMessage(c.userID, c.username, msg)
			}
		}
	}
}
