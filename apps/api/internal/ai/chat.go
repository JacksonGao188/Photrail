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

// ChatTool 是暴露给模型的函数。Parameters 是完整的 JSON Schema 对象。
type ChatTool struct {
	Name        string
	Description string
	Parameters  map[string]any
	Required    []string
}

// ChatMessage 是持久化到数据库的纯文本历史。工具调用只发生在单次请求内部，
// 不会跨请求保留 tool_use / tool_result 结构，避免历史膨胀。
type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// ToolTrace 记录一次工具调用，供前端展示「AI 已查询/操作了什么」。
type ToolTrace struct {
	Name   string          `json:"name"`
	Input  json.RawMessage `json:"input,omitempty"`
	Output string          `json:"output,omitempty"`
	Error  string          `json:"error,omitempty"`
}

type ChatOutcome struct {
	Reply     string
	Provider  string
	ToolCalls []ToolTrace
}

// ToolExecutor 在服务端执行工具。工具内部必须使用当前登录用户身份鉴权，
// 绝不能接受模型传入的用户 ID。
type ToolExecutor func(ctx context.Context, name string, input json.RawMessage) (string, error)

const (
	maxToolRounds     = 6
	maxToolOutputSize = 8000
	testCallTimeout   = 90 * time.Second
)

// Chat 运行一轮完整的「模型 ↔ 工具」循环，直到模型给出最终文本回复。
func (e *Engine) Chat(ctx context.Context, system string, history []ChatMessage, tools []ChatTool, exec ToolExecutor) (ChatOutcome, error) {
	if !e.Available() {
		return ChatOutcome{}, fmt.Errorf("AI 服务未配置")
	}
	if e.openAICompatible() {
		return e.chatOpenAICompatible(ctx, system, history, tools, exec)
	}
	return e.chatAnthropic(ctx, system, history, tools, exec)
}

// openAICompatible 判断当前配置是否走 OpenAI 兼容协议（如 DeepSeek）。
func (e *Engine) openAICompatible() bool {
	if e.protocol != "" {
		return e.protocol == "openai"
	}
	base := strings.ToLower(e.base)
	model := strings.ToLower(e.model)
	return strings.Contains(base, "deepseek") || strings.Contains(base, "openai") ||
		strings.Contains(model, "deepseek")
}

func (e *Engine) executeTool(ctx context.Context, exec ToolExecutor, name string, input json.RawMessage, traces *[]ToolTrace) (string, bool) {
	trace := ToolTrace{Name: name, Input: input}
	out, err := exec(ctx, name, input)
	if err != nil {
		trace.Error = err.Error()
		*traces = append(*traces, trace)
		// 把错误作为工具结果回传给模型，让模型向用户解释或改用其它方式。
		body, _ := json.Marshal(map[string]string{"error": err.Error()})
		return string(body), true
	}
	if len([]rune(out)) > maxToolOutputSize {
		out = string([]rune(out)[:maxToolOutputSize]) + "…（结果已截断）"
	}
	trace.Output = out
	if len([]rune(trace.Output)) > 600 {
		trace.Output = string([]rune(trace.Output)[:600]) + "…"
	}
	*traces = append(*traces, trace)
	return out, false
}

/* ------------------------------ Anthropic ------------------------------ */

func (e *Engine) chatAnthropic(ctx context.Context, system string, history []ChatMessage, tools []ChatTool, exec ToolExecutor) (ChatOutcome, error) {
	opts := []option.RequestOption{option.WithAPIKey(e.apiKey)}
	if e.base != "" {
		opts = append(opts, option.WithBaseURL(e.base))
	}
	client := anthropic.NewClient(opts...)

	toolParams := make([]anthropic.ToolUnionParam, 0, len(tools))
	for _, t := range tools {
		properties := t.Parameters["properties"]
		toolParams = append(toolParams, anthropic.ToolUnionParam{OfTool: &anthropic.ToolParam{
			Name:        t.Name,
			Description: anthropic.String(t.Description),
			InputSchema: anthropic.ToolInputSchemaParam{Properties: properties, Required: t.Required},
		}})
	}

	messages := make([]anthropic.MessageParam, 0, len(history)+maxToolRounds*2)
	for _, m := range history {
		if m.Content == "" {
			continue
		}
		if m.Role == "assistant" {
			messages = append(messages, anthropic.NewAssistantMessage(anthropic.NewTextBlock(m.Content)))
		} else {
			messages = append(messages, anthropic.NewUserMessage(anthropic.NewTextBlock(m.Content)))
		}
	}

	traces := []ToolTrace{}
	for round := 0; round < maxToolRounds; round++ {
		callCtx, cancel := context.WithTimeout(ctx, testCallTimeout)
		resp, err := client.Messages.New(callCtx, anthropic.MessageNewParams{
			Model:     anthropic.Model(e.model),
			MaxTokens: 4096,
			System:    []anthropic.TextBlockParam{{Text: system}},
			Messages:  messages,
			Tools:     toolParams,
		})
		cancel()
		if err != nil {
			return ChatOutcome{ToolCalls: traces}, err
		}
		if resp.StopReason == anthropic.StopReasonRefusal {
			return ChatOutcome{ToolCalls: traces}, fmt.Errorf("模型拒绝处理该请求")
		}

		var text strings.Builder
		assistantBlocks := make([]anthropic.ContentBlockParamUnion, 0, len(resp.Content))
		toolUses := make([]anthropic.ToolUseBlock, 0, 2)
		for _, block := range resp.Content {
			switch b := block.AsAny().(type) {
			case anthropic.TextBlock:
				if strings.TrimSpace(b.Text) != "" {
					text.WriteString(b.Text)
					assistantBlocks = append(assistantBlocks, anthropic.NewTextBlock(b.Text))
				}
			case anthropic.ToolUseBlock:
				toolUses = append(toolUses, b)
				assistantBlocks = append(assistantBlocks, anthropic.NewToolUseBlock(b.ID, b.Input, b.Name))
			}
		}

		if len(toolUses) == 0 {
			return ChatOutcome{Reply: strings.TrimSpace(text.String()), Provider: e.ProviderName(), ToolCalls: traces}, nil
		}
		messages = append(messages, anthropic.NewAssistantMessage(assistantBlocks...))

		resultBlocks := make([]anthropic.ContentBlockParamUnion, 0, len(toolUses))
		for _, use := range toolUses {
			out, failed := e.executeTool(ctx, exec, use.Name, use.Input, &traces)
			resultBlocks = append(resultBlocks, anthropic.NewToolResultBlock(use.ID, out, failed))
		}
		messages = append(messages, anthropic.NewUserMessage(resultBlocks...))
	}
	return ChatOutcome{ToolCalls: traces}, fmt.Errorf("工具调用轮次过多，请换一种说法再试")
}

/* --------------------------- OpenAI compatible --------------------------- */

type oaFunction struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Parameters  any    `json:"parameters,omitempty"`
}

type oaTool struct {
	Type     string     `json:"type"`
	Function oaFunction `json:"function"`
}

type oaToolCallFunction struct {
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}

type oaToolCall struct {
	ID       string             `json:"id"`
	Type     string             `json:"type"`
	Function oaToolCallFunction `json:"function"`
}

type oaMessage struct {
	Role       string       `json:"role"`
	Content    any          `json:"content,omitempty"`
	ToolCalls  []oaToolCall `json:"tool_calls,omitempty"`
	ToolCallID string       `json:"tool_call_id,omitempty"`
}

type oaChatRequest struct {
	Model       string      `json:"model"`
	Messages    []oaMessage `json:"messages"`
	Tools       []oaTool    `json:"tools,omitempty"`
	ToolChoice  string      `json:"tool_choice,omitempty"`
	Temperature float64     `json:"temperature,omitempty"`
}

type oaChatResponse struct {
	Choices []struct {
		Message      oaMessage `json:"message"`
		FinishReason string    `json:"finish_reason"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (e *Engine) chatCompletionsURL() string {
	base := strings.TrimRight(strings.TrimSpace(e.base), "/")
	if base == "" {
		base = "https://api.deepseek.com"
	}
	if strings.HasSuffix(base, "/chat/completions") {
		return base
	}
	return base + "/chat/completions"
}

func (e *Engine) chatOpenAICompatible(ctx context.Context, system string, history []ChatMessage, tools []ChatTool, exec ToolExecutor) (ChatOutcome, error) {
	oaTools := make([]oaTool, 0, len(tools))
	for _, t := range tools {
		oaTools = append(oaTools, oaTool{
			Type: "function",
			Function: oaFunction{
				Name:        t.Name,
				Description: t.Description,
				Parameters:  t.Parameters,
			},
		})
	}

	messages := make([]oaMessage, 0, len(history)+maxToolRounds*3)
	messages = append(messages, oaMessage{Role: "system", Content: system})
	for _, m := range history {
		if m.Content == "" {
			continue
		}
		messages = append(messages, oaMessage{Role: m.Role, Content: m.Content})
	}

	traces := []ToolTrace{}
	for round := 0; round < maxToolRounds; round++ {
		body, err := json.Marshal(oaChatRequest{
			Model:       e.model,
			Messages:    messages,
			Tools:       oaTools,
			ToolChoice:  "auto",
			Temperature: 0.4,
		})
		if err != nil {
			return ChatOutcome{ToolCalls: traces}, err
		}

		callCtx, cancel := context.WithTimeout(ctx, testCallTimeout)
		req, err := http.NewRequestWithContext(callCtx, http.MethodPost, e.chatCompletionsURL(), bytes.NewReader(body))
		if err != nil {
			cancel()
			return ChatOutcome{ToolCalls: traces}, err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+e.apiKey)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			cancel()
			return ChatOutcome{ToolCalls: traces}, err
		}
		raw, readErr := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
		_ = resp.Body.Close()
		cancel()
		if readErr != nil {
			return ChatOutcome{ToolCalls: traces}, readErr
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return ChatOutcome{ToolCalls: traces}, fmt.Errorf("AI 服务返回 %d: %s", resp.StatusCode, snippet(raw, 400))
		}

		var parsed oaChatResponse
		if err := json.Unmarshal(raw, &parsed); err != nil {
			return ChatOutcome{ToolCalls: traces}, fmt.Errorf("解析 AI 响应失败: %w", err)
		}
		if parsed.Error != nil {
			return ChatOutcome{ToolCalls: traces}, fmt.Errorf("AI 服务错误: %s", parsed.Error.Message)
		}
		if len(parsed.Choices) == 0 {
			return ChatOutcome{ToolCalls: traces}, fmt.Errorf("AI 未返回内容")
		}
		choice := parsed.Choices[0]
		if len(choice.Message.ToolCalls) == 0 {
			text, _ := choice.Message.Content.(string)
			return ChatOutcome{Reply: strings.TrimSpace(text), Provider: e.ProviderName(), ToolCalls: traces}, nil
		}

		assistant := oaMessage{Role: "assistant", ToolCalls: choice.Message.ToolCalls}
		if text, ok := choice.Message.Content.(string); ok && text != "" {
			assistant.Content = text
		}
		messages = append(messages, assistant)

		for _, call := range choice.Message.ToolCalls {
			input := json.RawMessage(call.Function.Arguments)
			if len(input) == 0 || !json.Valid(input) {
				input = json.RawMessage("{}")
			}
			out, _ := e.executeTool(ctx, exec, call.Function.Name, input, &traces)
			messages = append(messages, oaMessage{
				Role:       "tool",
				Content:    out,
				ToolCallID: call.ID,
			})
		}
	}
	return ChatOutcome{ToolCalls: traces}, fmt.Errorf("工具调用轮次过多，请换一种说法再试")
}

func snippet(raw []byte, max int) string {
	s := strings.TrimSpace(string(raw))
	if len(s) <= max {
		return s
	}
	return s[:max] + "…"
}
