package ai

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"

	"photrail/internal/model"
)

type Engine struct {
	apiKey   string
	model    string
	base     string
	protocol string
}

func New(apiKey, modelName, baseURL string) *Engine {
	return &Engine{apiKey: apiKey, model: modelName, base: baseURL}
}

// WithProtocol 显式指定协议（"openai" 或 "anthropic"）。用户自定义的
// OpenAI 兼容服务地址不一定包含 openai/deepseek 字样，必须由调用方声明。
func (e *Engine) WithProtocol(protocol string) *Engine {
	e.protocol = protocol
	return e
}

func (e *Engine) Available() bool { return strings.TrimSpace(e.apiKey) != "" }

func (e *Engine) ProviderName() string {
	if !e.Available() {
		return "builtin"
	}
	base := strings.ToLower(e.base)
	model := strings.ToLower(e.model)
	if strings.Contains(base, "deepseek") || strings.Contains(model, "deepseek") {
		return "deepseek"
	}
	if e.protocol == "openai" {
		return "openai-compatible"
	}
	return "claude"
}

// Generate 生成结构化的多日旅行攻略。Claude 不可用或调用失败时使用内置离线引擎。
func (e *Engine) Generate(ctx context.Context, req model.GuideRequest, pois []model.POI) (model.Guide, error) {
	if len(pois) == 0 {
		return model.Guide{}, fmt.Errorf("暂无可用于规划该城市的景点数据")
	}
	if e.Available() {
		guide, err := e.generateWithClaude(ctx, req, pois)
		if err == nil && len(guide.Content.Days) > 0 {
			return guide, nil
		}
		log.Printf("[ai] %s 生成失败，回退内置引擎: %v", e.ProviderName(), err)
	}
	guide := BuildBuiltinGuide(req, pois)
	return guide, nil
}

func (e *Engine) generateWithClaude(ctx context.Context, req model.GuideRequest, pois []model.POI) (model.Guide, error) {
	type poiBrief struct {
		Name         string   `json:"name"`
		Category     string   `json:"category"`
		City         string   `json:"city"`
		District     string   `json:"district"`
		Lat          float64  `json:"lat"`
		Lng          float64  `json:"lng"`
		Description  string   `json:"description"`
		Rating       float64  `json:"rating"`
		TicketPrice  string   `json:"ticketPrice"`
		OpeningHours string   `json:"openingHours"`
		Tags         []string `json:"tags"`
	}
	briefs := make([]poiBrief, 0, len(pois))
	for _, p := range pois {
		briefs = append(briefs, poiBrief{
			Name: p.Name, Category: p.Category, City: p.City, District: p.District,
			Lat: p.Lat, Lng: p.Lng, Description: p.Description, Rating: p.Rating,
			TicketPrice: p.TicketPrice, OpeningHours: p.OpeningHours, Tags: p.Tags,
		})
	}
	poiJSON, _ := json.MarshalIndent(briefs, "", " ")

	system := `你是「影迹 Photrail」的资深中文旅行规划师。你的任务是为用户生成一份可直接照着走的行程攻略。
必须严格遵守：
1. 只使用用户提供的景点清单中的真实景点，禁止虚构景点、坐标或营业信息。
2. 同一天的景点必须在地理上顺路；按上午、午后、傍晚、夜晚的节奏安排。
3. 输出必须是纯 JSON（不要 Markdown 代码块、不要前后解释），结构完全遵循下面模板。
4. 文案使用简体中文，具体、有画面感，避免空泛套话；每段 40-80 字。
5. 金额使用人民币数值（budgetBreakdown 的 amount 为数字），费用字段（cost）为字符串如 "¥60" / "免费"。
6. 天数、预算与用户要求一致；预算分解总和应接近用户预算。
7. 所有文案中提到的天数必须与用户输入的天数一致，禁止出现“三天”“四天”等不符的表述。`

	schema := `{
  "title": "string，攻略标题，16 字以内，有画面感",
  "content": {
    "summary": "string，120 字以内的行程总览",
    "highlights": ["string，3-5 条本次旅程亮点"],
    "days": [
      {
        "day": 1,
        "theme": "string，当天主题，如 湖山晨光与老城烟火",
        "items": [
          {
            "time": "09:00",
            "title": "string，这一站的活动标题",
            "poiName": "string，必须与提供的景点名称完全一致",
            "lat": 30.2459,
            "lng": 120.15,
            "description": "string，为什么来、怎么玩",
            "cost": "¥60",
            "tips": "string，预约/排队/拍摄机位等实用建议",
            "category": "string，景点分类"
          }
        ]
      }
    ],
    "budgetBreakdown": [{"label": "住宿", "amount": 900, "note": "string"}],
    "packing": ["string"],
    "tips": ["string，3-6 条实用提醒"]
  }
}`

	prompt := fmt.Sprintf(`请为以下需求生成旅行攻略：
城市：%s
天数：%d 天
总预算：%.0f 元人民币
同行类型：%s
旅行节奏：%s
兴趣偏好：%s
额外要求：%s

可使用的景点清单（严格使用）：
%s

请严格按照以下 JSON 模板输出（字段名与层级必须一致）：
%s`,
		req.City, req.Days, req.Budget, req.TravelerType, req.Pace,
		strings.Join(req.Interests, "、"), orDefault(req.ExtraNotes, "无"), string(poiJSON), schema)

	opts := []option.RequestOption{option.WithAPIKey(e.apiKey)}
	if e.base != "" {
		opts = append(opts, option.WithBaseURL(e.base))
	}
	client := anthropic.NewClient(opts...)

	callCtx, cancel := context.WithTimeout(ctx, 100*time.Second)
	defer cancel()

	resp, err := client.Messages.New(callCtx, anthropic.MessageNewParams{
		Model:     anthropic.Model(e.model),
		MaxTokens: 8000,
		System:    []anthropic.TextBlockParam{{Text: system}},
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(anthropic.NewTextBlock(prompt)),
		},
	})
	if err != nil {
		return model.Guide{}, err
	}
	if resp.StopReason == anthropic.StopReasonRefusal {
		return model.Guide{}, fmt.Errorf("模型拒绝生成该内容")
	}
	var text strings.Builder
	for _, block := range resp.Content {
		if tb, ok := block.AsAny().(anthropic.TextBlock); ok {
			text.WriteString(tb.Text)
		}
	}
	raw := extractJSON(text.String())
	if raw == "" {
		return model.Guide{}, fmt.Errorf("模型未返回 JSON")
	}
	var parsed struct {
		Title   string             `json:"title"`
		Content model.GuideContent `json:"content"`
	}
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return model.Guide{}, fmt.Errorf("解析模型 JSON: %w", err)
	}
	if len(parsed.Content.Days) == 0 {
		return model.Guide{}, fmt.Errorf("模型返回的行程为空")
	}

	poiByName := map[string]model.POI{}
	for _, p := range pois {
		poiByName[p.Name] = p
	}
	for di := range parsed.Content.Days {
		parsed.Content.Days[di].Day = di + 1
		for ii := range parsed.Content.Days[di].Items {
			item := &parsed.Content.Days[di].Items[ii]
			if p, ok := poiByName[item.POIName]; ok {
				item.Lat = p.Lat
				item.Lng = p.Lng
				if item.Category == "" {
					item.Category = p.Category
				}
			}
		}
	}
	if parsed.Content.Summary == "" {
		parsed.Content.Summary = fmt.Sprintf("%d 天 %s 行程，按地理顺序串联核心景点。", req.Days, req.City)
	}
	if parsed.Title == "" {
		parsed.Title = fmt.Sprintf("%s %d 日漫游", req.City, req.Days)
	}

	return model.Guide{
		Title:       parsed.Title,
		City:        req.City,
		Days:        req.Days,
		Budget:      req.Budget,
		Interests:   req.Interests,
		Content:     parsed.Content,
		GeneratedBy: e.ProviderName(),
	}, nil
}

func extractJSON(s string) string {
	start := strings.Index(s, "{")
	end := strings.LastIndex(s, "}")
	if start < 0 || end <= start {
		return ""
	}
	return s[start : end+1]
}

func orDefault(s, fallback string) string {
	if strings.TrimSpace(s) == "" {
		return fallback
	}
	return s
}
