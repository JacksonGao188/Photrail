package server

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"trailog/internal/ai"
	"trailog/internal/cache"
	"trailog/internal/config"
	"trailog/internal/geo"
	"trailog/internal/media"
	"trailog/internal/realtime"
	"trailog/internal/store"
)

type Server struct {
	cfg     config.Config
	store   *store.Store
	cache   *cache.Cache
	storage media.Storage
	ai      *ai.Engine
	planner *geo.Planner
	hub     *realtime.Hub
	router  *gin.Engine

	// AI 助手任务队列：taskID -> cancel，用于删除会话时中止正在执行的任务。
	assistantCancelMu sync.Mutex
	assistantCancels  map[string]context.CancelFunc
}

func New(cfg config.Config, st *store.Store, ca *cache.Cache, storage media.Storage, engine *ai.Engine) *Server {
	s := &Server{
		cfg:     cfg,
		store:   st,
		cache:   ca,
		storage: storage,
		ai:      engine,
		planner: geo.NewPlanner(cfg.AMapWebKey),
		hub:     realtime.NewHub(),

		assistantCancels: map[string]context.CancelFunc{},
	}
	s.hub.OnClientMessage = s.handleChatClientMessage
	s.router = gin.New()
	s.router.Use(gin.Logger(), gin.Recovery(), s.corsMiddleware)
	s.router.MaxMultipartMemory = 32 << 20
	s.routes()
	return s
}

func (s *Server) Handler() http.Handler { return s.router }

func (s *Server) routes() {
	if d, ok := s.storage.(interface{ Dir() string }); ok {
		uploads := serveUploads(d.Dir())
		s.router.GET("/uploads/*filepath", uploads)
		s.router.HEAD("/uploads/*filepath", uploads)
	}

	api := s.router.Group("/api")
	api.GET("/health", s.health)
	api.GET("/themes", s.listThemes)
	api.GET("/watermarks/templates", s.watermarkTemplates)
	api.POST("/auth/register", s.register)
	api.POST("/auth/login", s.login)
	api.GET("/auth/me", s.authRequired, s.me)

	api.PATCH("/users/me", s.authRequired, s.updateProfile)
	api.GET("/me/stats", s.authRequired, s.myStats)
	api.GET("/users/:username", s.authOptional, s.getProfile)
	api.GET("/users/:username/footprints", s.authOptional, s.getFootprints)
	api.POST("/users/:username/follow", s.authRequired, s.toggleFollow)
	api.GET("/users/:username/followers", s.authOptional, s.listFollowers)
	api.GET("/users/:username/following", s.authOptional, s.listFollowing)

	api.GET("/cities", s.listCities)
	api.GET("/cities/sites", s.listCitySites)
	api.GET("/regions", s.listRegions)
	api.GET("/pois", s.listPOIs)
	api.GET("/pois/:id", s.getPOI)
	api.GET("/search", s.search)

	api.GET("/posts", s.authOptional, s.listPosts)
	api.POST("/posts", s.authRequired, s.createPost)
	api.GET("/posts/:id", s.authOptional, s.getPost)
	api.PATCH("/posts/:id", s.authRequired, s.updatePost)
	api.DELETE("/posts/:id", s.authRequired, s.deletePost)
	api.POST("/posts/:id/like", s.authRequired, s.toggleLike)
	api.POST("/posts/:id/save", s.authRequired, s.toggleSave)
	api.GET("/posts/:id/comments", s.listComments)
	api.POST("/posts/:id/comments", s.authRequired, s.addComment)

	// 私信：HTTP 负责历史与写入，WebSocket 负责实时推送。
	api.GET("/ws", s.chatSocket)
	api.GET("/conversations", s.authRequired, s.listConversations)
	api.POST("/conversations", s.authRequired, s.openConversation)
	api.DELETE("/conversations/:id", s.authRequired, s.deleteConversation)
	api.GET("/conversations/:id/messages", s.authRequired, s.listMessages)
	api.POST("/conversations/:id/messages", s.authRequired, s.sendMessage)
	api.DELETE("/conversations/:id/messages/:messageId", s.authRequired, s.deleteMessage)
	api.POST("/conversations/:id/read", s.authRequired, s.readConversation)
	api.GET("/messages/unread", s.authRequired, s.unreadTotal)
	api.GET("/messages/users", s.authRequired, s.searchChatUsers)

	api.POST("/uploads", s.authRequired, s.upload)

	api.POST("/ai/guide", s.authRequired, s.generateGuide)
	api.POST("/ai/route", s.authRequired, s.planRoute)

	// AI 助手：会话历史 + 带工具调用的一轮对话。工具只能操作当前登录用户的数据。
	api.GET("/ai/assistant/settings", s.authRequired, s.getAIAssistantSettings)
	api.PUT("/ai/assistant/settings", s.authRequired, s.saveAIAssistantSettings)
	api.POST("/ai/assistant/settings/test", s.authRequired, s.testAIAssistantSettings)
	api.DELETE("/ai/assistant/settings", s.authRequired, s.deleteAIAssistantSettings)
	api.GET("/ai/assistant/conversations", s.authRequired, s.listAIAssistantConversations)
	api.POST("/ai/assistant/conversations", s.authRequired, s.createAIAssistantConversation)
	api.POST("/ai/assistant/chat", s.authRequired, s.aiAssistantChat)
	api.GET("/ai/assistant/tasks", s.authRequired, s.listAIAssistantTasks)
	api.GET("/ai/assistant/tasks/:id", s.authRequired, s.getAIAssistantTask)
	api.GET("/ai/assistant/conversations/:id/messages", s.authRequired, s.listAIAssistantMessages)
	api.PATCH("/ai/assistant/conversations/:id", s.authRequired, s.updateAIAssistantConversation)
	api.DELETE("/ai/assistant/conversations/:id", s.authRequired, s.deleteAIAssistantConversation)
	api.POST("/ai/assistant/conversations/:id/share", s.authRequired, s.shareAIAssistantConversation)
	api.DELETE("/ai/assistant/conversations/:id/share", s.authRequired, s.unshareAIAssistantConversation)
	// 分享页由持有链接的访客访问，不需要登录。
	api.GET("/ai/assistant/share/:token", s.getAIAssistantSharedConversation)
	api.GET("/guides", s.listGuides)
	api.POST("/guides", s.authRequired, s.saveGuide)
	api.GET("/guides/:id", s.getGuide)
	api.GET("/routes", s.listRoutes)
	api.POST("/routes", s.authRequired, s.saveRoute)
	api.GET("/routes/:id", s.getRoute)
}

// serveUploads 提供本地磁盘媒体文件。文件名都是 UUID 或固定 seed key，
// 内容不会原地变更，因此可以放心给浏览器一年期的 immutable 缓存。
func serveUploads(dir string) gin.HandlerFunc {
	fileServer := http.StripPrefix("/uploads", http.FileServer(http.Dir(dir)))
	return func(c *gin.Context) {
		rel := strings.TrimPrefix(c.Param("filepath"), "/")
		if rel != "" && !strings.Contains(rel, "..") {
			full := filepath.Join(dir, filepath.FromSlash(rel))
			if info, err := os.Stat(full); err == nil && !info.IsDir() {
				c.Header("Cache-Control", "public, max-age=31536000, immutable")
				c.Header("X-Content-Type-Options", "nosniff")
			}
		}
		fileServer.ServeHTTP(c.Writer, c.Request)
	}
}

func (s *Server) health(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
	defer cancel()

	dbOK := s.store.Ping(ctx) == nil
	body := gin.H{
		"status":  "ok",
		"time":    time.Now().Format(time.RFC3339),
		"db":      dbOK,
		"redis":   s.cache.Enabled(),
		"storage": s.storage.Driver(),
		"ai":      s.ai.ProviderName(),
		"map":     s.cfg.AMapWebKey != "",
	}
	if !dbOK {
		body["status"] = "degraded"
		c.JSON(http.StatusServiceUnavailable, body)
		return
	}
	c.JSON(http.StatusOK, body)
}

var supportedWatermarks = []gin.H{
	{"id": "classic", "name": "旅行手记", "description": "左下角城市 · 日期，像一本随行手账", "accent": "#F4E9D8"},
	{"id": "minimal", "name": "极简署名", "description": "右下角 @用户名，轻巧不打扰画面", "accent": "#FFFFFF"},
	{"id": "film", "name": "胶片边框", "description": "底部胶卷式信息条，记录相机与参数", "accent": "#E8C547"},
	{"id": "badge", "name": "行迹徽章", "description": "左上角圆形徽章，强化个人品牌", "accent": "#E4572E"},
	{"id": "none", "name": "不添加水印", "description": "保持照片原始构图", "accent": "#78716C"},
}

func (s *Server) watermarkTemplates(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"templates": supportedWatermarks})
}

func (s *Server) corsMiddleware(c *gin.Context) {
	origin := c.GetHeader("Origin")
	allowed := false
	for _, o := range s.cfg.AllowedOrigins {
		if strings.TrimSpace(o) == origin {
			allowed = true
			break
		}
	}
	if allowed && origin != "" {
		c.Header("Access-Control-Allow-Origin", origin)
		c.Header("Vary", "Origin")
		c.Header("Access-Control-Allow-Credentials", "true")
		c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Requested-With")
		c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		c.Header("Access-Control-Max-Age", "86400")
	}
	if c.Request.Method == http.MethodOptions {
		c.AbortWithStatus(http.StatusNoContent)
		return
	}
	c.Next()
}
