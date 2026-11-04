package model

import "time"

// AIConversation 是 AI 助手的一次连续对话。每个会话只属于一个用户。
type AIConversation struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Preview   string    `json:"preview,omitempty"`
	Pinned    bool      `json:"pinned"`
	Shared    bool      `json:"shared"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	// ShareToken 只在服务端使用，绝不返回给前端；前端只拿到拼接好的分享路径。
	ShareToken string `json:"-"`
}

// AIMessage 是 AI 助手里的一条消息。assistant 消息的 Metadata 中会记录
// provider 与 toolCalls，前端据此展示「已使用哪些工具」。
type AIMessage struct {
	ID             string         `json:"id"`
	ConversationID string         `json:"conversationId"`
	Role           string         `json:"role"`
	Content        string         `json:"content"`
	Metadata       map[string]any `json:"metadata,omitempty"`
	CreatedAt      time.Time      `json:"createdAt"`
}

// AIUserSettings 是用户自己配置的模型服务信息。APIKeyCipher 永远不返回给前端。
type AIUserSettings struct {
	UserID       string    `json:"-"`
	Provider     string    `json:"provider"`
	BaseURL      string    `json:"baseUrl"`
	Model        string    `json:"model"`
	APIKeyCipher string    `json:"-"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

// PostStatBucket 是按类型 / 城市 / 月份聚合的一组动态数据。
type PostStatBucket struct {
	Key      string `json:"key"`
	Posts    int    `json:"posts"`
	Likes    int    `json:"likes"`
	Comments int    `json:"comments"`
	Saves    int    `json:"saves"`
}

type PostStatItem struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Type      string    `json:"type"`
	City      string    `json:"city"`
	Likes     int       `json:"likes"`
	Comments  int       `json:"comments"`
	Saves     int       `json:"saves"`
	CreatedAt time.Time `json:"createdAt"`
}

// PostStats 是「我的动态统计报表」的聚合结果，只统计当前用户自己的动态。
type PostStats struct {
	RangeDays     int              `json:"rangeDays"`
	Since         time.Time        `json:"since"`
	TotalPosts    int              `json:"totalPosts"`
	TotalLikes    int              `json:"totalLikes"`
	TotalComments int              `json:"totalComments"`
	TotalSaves    int              `json:"totalSaves"`
	Followers     int              `json:"followers"`
	Following     int              `json:"following"`
	ByType        []PostStatBucket `json:"byType"`
	ByCity        []PostStatBucket `json:"byCity"`
	ByMonth       []PostStatBucket `json:"byMonth"`
	TopPosts      []PostStatItem   `json:"topPosts"`
}
