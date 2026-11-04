package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// pingTimeout 是连通性测试的硬超时。测试只发一次最小请求，
// 用户改完配置后不用等太久。
const pingTimeout = 20 * time.Second

// Ping 用一次极小的模型调用验证 API Key、Base URL 与模型名称是否可用。
// 返回的错误已经转成可以直接展示给用户的中文提示。
func (e *Engine) Ping(ctx context.Context) error {
	if !e.Available() {
		return fmt.Errorf("请填写你自己的 API Key")
	}
	if strings.TrimSpace(e.model) == "" {
		return fmt.Errorf("请填写模型名称")
	}
	ctx, cancel := context.WithTimeout(ctx, pingTimeout)
	defer cancel()
	if e.openAICompatible() {
		return e.pingOpenAICompatible(ctx)
	}
	return e.pingAnthropic(ctx)
}

func (e *Engine) pingOpenAICompatible(ctx context.Context) error {
	body, err := json.Marshal(struct {
		Model     string      `json:"model"`
		Messages  []oaMessage `json:"messages"`
		MaxTokens int         `json:"max_tokens"`
	}{
		Model:     e.model,
		Messages:  []oaMessage{{Role: "user", Content: "ping"}},
		MaxTokens: 1,
	})
	if err != nil {
		return fmt.Errorf("构造测试请求失败")
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, e.chatCompletionsURL(), bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("Base URL 无效：%v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+e.apiKey)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return networkError(err)
	}
	raw, readErr := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	_ = resp.Body.Close()
	if readErr != nil {
		return fmt.Errorf("读取服务响应失败：%v", readErr)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return statusError(resp.StatusCode, raw)
	}

	var parsed oaChatResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return fmt.Errorf("服务返回的不是 OpenAI 兼容格式，请检查 Base URL")
	}
	if parsed.Error != nil {
		return fmt.Errorf("%s", strings.TrimSpace(parsed.Error.Message))
	}
	if len(parsed.Choices) == 0 {
		return fmt.Errorf("服务没有返回任何结果，请检查模型名称")
	}
	return nil
}

func (e *Engine) pingAnthropic(ctx context.Context) error {
	opts := []option.RequestOption{option.WithAPIKey(e.apiKey)}
	if e.base != "" {
		opts = append(opts, option.WithBaseURL(e.base))
	}
	client := anthropic.NewClient(opts...)
	_, err := client.Messages.New(ctx, anthropic.MessageNewParams{
		Model:     anthropic.Model(e.model),
		MaxTokens: 1,
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(anthropic.NewTextBlock("ping")),
		},
	})
	if err != nil {
		return fmt.Errorf("%s", friendlyAnthropicError(err))
	}
	return nil
}

func networkError(err error) error {
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "context deadline exceeded"), strings.Contains(msg, "timeout"):
		return fmt.Errorf("连接超时，请检查 Base URL 或网络")
	case strings.Contains(msg, "no such host"):
		return fmt.Errorf("域名无法解析，请检查 Base URL")
	case strings.Contains(msg, "connection refused"):
		return fmt.Errorf("服务拒绝连接，请检查 Base URL 与端口")
	default:
		return fmt.Errorf("无法连接模型服务：%v", err)
	}
}

func statusError(status int, raw []byte) error {
	detail := snippet(raw, 300)
	switch status {
	case http.StatusBadRequest:
		return withDetail("请求被拒绝，请检查模型名称与 Base URL", detail)
	case http.StatusUnauthorized, http.StatusForbidden:
		return withDetail("API Key 无效或没有访问权限", detail)
	case http.StatusNotFound:
		return withDetail("接口地址不存在，请检查 Base URL", detail)
	case http.StatusTooManyRequests:
		return withDetail("请求过于频繁或账户额度不足", detail)
	default:
		if detail != "" {
			return fmt.Errorf("服务返回 %d：%s", status, detail)
		}
		return fmt.Errorf("服务返回 %d", status)
	}
}

func withDetail(msg, detail string) error {
	detail = strings.TrimSpace(detail)
	// 详情里可能包含原始 HTML 或冗长 JSON，太长就不再展示。
	if detail == "" || len([]rune(detail)) < 8 {
		return fmt.Errorf("%s", msg)
	}
	return fmt.Errorf("%s（%s）", msg, detail)
}

func friendlyAnthropicError(err error) string {
	msg := err.Error()
	lower := strings.ToLower(msg)
	switch {
	case strings.Contains(lower, "401"), strings.Contains(lower, "403"),
		strings.Contains(lower, "authentication"), strings.Contains(lower, "invalid api key"):
		return "API Key 无效或没有访问权限"
	case strings.Contains(lower, "404"), strings.Contains(lower, "not found"):
		return "模型不存在，请检查模型名称"
	case strings.Contains(lower, "timeout"), strings.Contains(lower, "deadline"):
		return "连接超时，请检查 Base URL 或网络"
	default:
		return "连接失败：" + msg
	}
}
