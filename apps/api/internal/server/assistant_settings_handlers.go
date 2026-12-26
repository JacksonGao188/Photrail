package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"photrail/internal/ai"
	"photrail/internal/model"
	"photrail/internal/secure"
)

var errAINotConfigured = errors.New("ai not configured")

type aiSettingsView struct {
	Configured bool   `json:"configured"`
	Provider   string `json:"provider"`
	BaseURL    string `json:"baseUrl"`
	Model      string `json:"model"`
	KeyHint    string `json:"keyHint"`
	UpdatedAt  string `json:"updatedAt,omitempty"`
}

type aiSettingsRequest struct {
	Provider string `json:"provider"`
	BaseURL  string `json:"baseUrl"`
	Model    string `json:"model"`
	APIKey   string `json:"apiKey"`
}

type normalizedAISettings struct {
	Provider string
	BaseURL  string
	Model    string
}

// normalizeAISettings 校验并补齐服务端默认值，保存与连通性测试共用同一套规则。
func normalizeAISettings(req aiSettingsRequest) (normalizedAISettings, error) {
	provider := strings.ToLower(strings.TrimSpace(req.Provider))
	baseURL := strings.TrimSpace(req.BaseURL)
	modelName := strings.TrimSpace(req.Model)

	switch provider {
	case "deepseek":
		if baseURL == "" {
			baseURL = "https://api.deepseek.com"
		}
		if modelName == "" {
			modelName = "deepseek-chat"
		}
	case "anthropic":
		if modelName == "" {
			modelName = "claude-sonnet-5-5"
		}
	case "compatible":
		if baseURL == "" || modelName == "" {
			return normalizedAISettings{}, fmt.Errorf("自定义服务需要填写 Base URL 与模型名称")
		}
	default:
		return normalizedAISettings{}, fmt.Errorf("请选择模型服务类型")
	}

	if len([]rune(baseURL)) > 400 || len([]rune(modelName)) > 120 {
		return normalizedAISettings{}, fmt.Errorf("地址或模型名称过长")
	}
	if baseURL != "" {
		u, err := url.Parse(baseURL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			return normalizedAISettings{}, fmt.Errorf("Base URL 必须是合法的 http(s) 地址")
		}
	}
	return normalizedAISettings{Provider: provider, BaseURL: baseURL, Model: modelName}, nil
}

// protocolForProvider 决定使用哪套模型协议：DeepSeek 与自定义服务走
// OpenAI 兼容的 /chat/completions，Anthropic 走官方 Messages API。
func protocolForProvider(provider string) string {
	if provider == "deepseek" || provider == "compatible" {
		return "openai"
	}
	return "anthropic"
}

func (s *Server) aiSettingsView(st *model.AIUserSettings) *aiSettingsView {
	if st == nil {
		return &aiSettingsView{Configured: false}
	}
	view := &aiSettingsView{
		Configured: true,
		Provider:   st.Provider,
		BaseURL:    st.BaseURL,
		Model:      st.Model,
	}
	if key, err := secure.Decrypt(st.APIKeyCipher, s.cfg.JWTSecret); err == nil {
		view.KeyHint = secure.Mask(key)
	} else {
		view.KeyHint = "已保存"
	}
	if !st.UpdatedAt.IsZero() {
		view.UpdatedAt = st.UpdatedAt.UTC().Format("2006-01-02T15:04:05Z")
	}
	return view
}

func (s *Server) getAIAssistantSettings(c *gin.Context) {
	st, err := s.store.GetAIUserSettings(c.Request.Context(), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取 AI 配置失败")
		return
	}
	ok(c, gin.H{"settings": s.aiSettingsView(st)})
}

func (s *Server) saveAIAssistantSettings(c *gin.Context) {
	var req aiSettingsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "配置格式有误")
		return
	}
	norm, err := normalizeAISettings(req)
	if err != nil {
		fail(c, http.StatusBadRequest, "bad_request", err.Error())
		return
	}

	userID := currentUserID(c)
	ctx := c.Request.Context()
	apiKey := strings.TrimSpace(req.APIKey)
	var cipher, plainKey string
	if apiKey == "" {
		existing, err := s.store.GetAIUserSettings(ctx, userID)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "读取已有配置失败")
			return
		}
		if existing == nil {
			fail(c, http.StatusBadRequest, "bad_request", "请填写你自己的 API Key")
			return
		}
		cipher = existing.APIKeyCipher
		plainKey, err = secure.Decrypt(existing.APIKeyCipher, s.cfg.JWTSecret)
		if err != nil || strings.TrimSpace(plainKey) == "" {
			fail(c, http.StatusBadRequest, "bad_request", "已保存的 API Key 无法解密，请重新填写")
			return
		}
	} else {
		if len([]rune(apiKey)) > 512 {
			fail(c, http.StatusBadRequest, "bad_request", "API Key 过长")
			return
		}
		encrypted, err := secure.Encrypt(apiKey, s.cfg.JWTSecret)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "保存 API Key 失败")
			return
		}
		cipher = encrypted
		plainKey = apiKey
	}

	// 保存前先做一次真实调用：Key、Base URL 或模型名写错时禁止落库，
	// 避免用户以为配置成功、实际一聊天就失败。
	engine := ai.New(plainKey, norm.Model, norm.BaseURL).WithProtocol(protocolForProvider(norm.Provider))
	if err := engine.Ping(ctx); err != nil {
		fail(c, http.StatusBadRequest, "ai_test_failed", "连通性测试失败，配置未保存："+err.Error())
		return
	}

	if err := s.store.SaveAIUserSettings(ctx, model.AIUserSettings{
		UserID:       userID,
		Provider:     norm.Provider,
		BaseURL:      norm.BaseURL,
		Model:        norm.Model,
		APIKeyCipher: cipher,
	}); err != nil {
		fail(c, http.StatusInternalServerError, "internal", "保存 AI 配置失败")
		return
	}

	st, err := s.store.GetAIUserSettings(ctx, userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "读取 AI 配置失败")
		return
	}
	ok(c, gin.H{"settings": s.aiSettingsView(st)})
}

// testAIAssistantSettings 用当前表单里的配置发一次最小请求。
// 没有填写新 Key 时沿用已保存的 Key，方便用户只改 Base URL / 模型名后先测试。
func (s *Server) testAIAssistantSettings(c *gin.Context) {
	var req aiSettingsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "配置格式有误")
		return
	}
	norm, err := normalizeAISettings(req)
	if err != nil {
		fail(c, http.StatusBadRequest, "bad_request", err.Error())
		return
	}

	ctx := c.Request.Context()
	userID := currentUserID(c)
	plainKey := strings.TrimSpace(req.APIKey)
	if plainKey == "" {
		existing, err := s.store.GetAIUserSettings(ctx, userID)
		if err != nil {
			fail(c, http.StatusInternalServerError, "internal", "读取已有配置失败")
			return
		}
		if existing == nil {
			fail(c, http.StatusBadRequest, "bad_request", "请填写你自己的 API Key")
			return
		}
		plainKey, err = secure.Decrypt(existing.APIKeyCipher, s.cfg.JWTSecret)
		if err != nil || strings.TrimSpace(plainKey) == "" {
			fail(c, http.StatusBadRequest, "bad_request", "已保存的 API Key 无法解密，请重新填写")
			return
		}
	}

	started := time.Now()
	engine := ai.New(plainKey, norm.Model, norm.BaseURL).WithProtocol(protocolForProvider(norm.Provider))
	if err := engine.Ping(ctx); err != nil {
		fail(c, http.StatusBadRequest, "ai_test_failed", "连通性测试失败："+err.Error())
		return
	}
	ok(c, gin.H{
		"ok":        true,
		"model":     norm.Model,
		"latencyMs": time.Since(started).Milliseconds(),
	})
}

func (s *Server) deleteAIAssistantSettings(c *gin.Context) {
	deleted, err := s.store.DeleteAIUserSettings(c.Request.Context(), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "删除 AI 配置失败")
		return
	}
	if !deleted {
		fail(c, http.StatusNotFound, "not_found", "还没有保存过 AI 配置")
		return
	}
	ok(c, gin.H{"deleted": true})
}

// userAIEngine 解密当前用户自己的 API Key，并按服务类型选择协议。
// 平台不提供 Key：没有配置时返回 errAINotConfigured。
func (s *Server) userAIEngine(ctx context.Context, userID string) (*ai.Engine, *model.AIUserSettings, error) {
	st, err := s.store.GetAIUserSettings(ctx, userID)
	if err != nil {
		return nil, nil, err
	}
	if st == nil {
		return nil, nil, errAINotConfigured
	}
	key, err := secure.Decrypt(st.APIKeyCipher, s.cfg.JWTSecret)
	if err != nil || strings.TrimSpace(key) == "" {
		return nil, st, fmt.Errorf("API Key 解密失败，请重新保存配置")
	}
	protocol := "anthropic"
	if st.Provider == "deepseek" || st.Provider == "compatible" {
		protocol = "openai"
	}
	return ai.New(key, st.Model, st.BaseURL).WithProtocol(protocol), st, nil
}
