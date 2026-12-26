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

	"photrail/internal/geo"
	"photrail/internal/model"
)

var routeModes = map[string]bool{
	"walking": true, "cycling": true, "motorcycle": true, "taxi": true,
	"car": true, "bus": true, "boat": true, "flight": true,
	"driving": true, "transit": true,
}

var routeModeLabels = map[string]string{
	"auto":    "AI 决策",
	"walking": "步行", "cycling": "骑行", "motorcycle": "摩托车", "taxi": "打车",
	"car": "自驾", "bus": "公交", "boat": "坐船", "flight": "飞机",
	"driving": "自驾", "transit": "公共交通",
}

var routePreferences = map[string]bool{
	"budget": true, "time": true, "less-walk": true,
	"photo": true, "family": true, "relaxed": true,
}

// PlanRoute 让模型基于用户选中的地点给出顺序、交通方式和取舍建议。
// 模型不可用或输出不合法时，使用确定性的内置规则兜底，保证规划始终可用。
func (e *Engine) PlanRoute(ctx context.Context, req model.RouteAIRequest) model.RouteAIPlan {
	if e.Available() {
		plan, err := e.planRouteWithClaude(ctx, req)
		if err == nil {
			plan = sanitizeRoutePlan(plan, req)
			if len(plan.Order) > 0 && len(plan.Suggestions) > 0 {
				return plan
			}
			log.Printf("[ai] 路线结果不完整，回退内置引擎")
		} else {
			log.Printf("[ai] %s 路线生成失败，回退内置引擎: %v", e.ProviderName(), err)
		}
	}
	return BuildBuiltinRoutePlan(req)
}

func (e *Engine) planRouteWithClaude(ctx context.Context, req model.RouteAIRequest) (model.RouteAIPlan, error) {
	type pointBrief struct {
		Name    string  `json:"name"`
		Address string  `json:"address,omitempty"`
		Lat     float64 `json:"lat"`
		Lng     float64 `json:"lng"`
	}
	briefs := make([]pointBrief, 0, len(req.Waypoints))
	for _, p := range req.Waypoints {
		briefs = append(briefs, pointBrief{Name: p.Name, Address: p.Address, Lat: p.Lat, Lng: p.Lng})
	}
	pointsJSON, _ := json.MarshalIndent(briefs, "", " ")

	system := `你是「影迹 Photrail」的资深城市路线规划师。用户已经选好想去的地点，你只需要在这些真实地点之间做排序与交通建议。
必须严格遵守：
1. 只能使用用户提供的地点，禁止增加、删除或改写地点名称。
2. order 数组必须包含且只包含用户提供的所有地点名称，按你最推荐的游览顺序排列。
3. 结合用户手动选择的交通方式、偏好、预算与备注，给出真正可执行的规划。
4. suggestions 提供 3-4 个有明确取舍的备选方案，至少覆盖“省钱”和“省时间”两个方向；每个方案可以带一个建议交通方式，供用户一键切换。
5. 如果用户选择“AI 决策”，请根据地点间距选择一种最合适的主要交通方式：相邻地点普遍在 2 公里内优先 walking；2–8 公里优先 cycling 或 bus；8–80 公里优先 taxi 或 car；80 公里以上优先 car；300 公里以上优先 flight。带娃、省时间可优先 taxi，省钱可优先 bus 或 walking。
6. 除“AI 决策”外，suggestedMode 只能是：walking（步行）、cycling（骑行）、motorcycle（摩托车）、taxi（打车）、car（自驾）、bus（公交）、boat（坐船）、flight（飞机）。
7. 输出纯 JSON（不要 Markdown 代码块、不要前后解释），字段名严格遵循模板；所有文案使用简体中文。
8. 不要虚构营业时间、票价或距离数字；不确定的信息用“建议现场确认”等表述。`

	schema := `{
  "title": "string，18 字以内的路线标题",
  "summary": "string，80 字以内，说明这条路线为什么适合用户",
  "strategy": "string，60 字以内，一句话概括排序与交通策略",
  "order": ["string，地点名称，必须来自用户清单"],
  "suggestedMode": "walking|cycling|motorcycle|taxi|car|bus|boat|flight",
  "suggestions": [
    {
      "id": "budget",
      "label": "省钱路线",
      "description": "string，怎么做、能省在哪",
      "tradeoff": "string，需要牺牲什么",
      "mode": "bus",
      "preferences": ["budget"]
    }
  ],
  "tips": ["string，3-5 条针对这条路线的时间、预约、导航或拍照提醒"]
}`

	prompt := fmt.Sprintf(`请为下面这组已选地点生成最合适的游览顺序与交通建议：
城市：%s
用户当前选择的交通方式：%s
用户偏好：%s
预算：%s
用户备注：%s
地点清单（只能使用这些地点）：
%s

请严格按照以下 JSON 模板输出：
%s`,
		orDefault(req.City, "未指定"),
		routeModeLabel(req.Mode),
		orDefault(strings.Join(req.Preferences, "、"), "无特别偏好"),
		budgetText(req.Budget),
		orDefault(req.Note, "无"),
		string(pointsJSON), schema)

	opts := []option.RequestOption{option.WithAPIKey(e.apiKey)}
	if e.base != "" {
		opts = append(opts, option.WithBaseURL(e.base))
	}
	client := anthropic.NewClient(opts...)

	callCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()

	resp, err := client.Messages.New(callCtx, anthropic.MessageNewParams{
		Model:     anthropic.Model(e.model),
		MaxTokens: 2200,
		System:    []anthropic.TextBlockParam{{Text: system}},
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(anthropic.NewTextBlock(prompt)),
		},
	})
	if err != nil {
		return model.RouteAIPlan{}, err
	}
	if resp.StopReason == anthropic.StopReasonRefusal {
		return model.RouteAIPlan{}, fmt.Errorf("模型拒绝生成该内容")
	}
	var text strings.Builder
	for _, block := range resp.Content {
		if tb, ok := block.AsAny().(anthropic.TextBlock); ok {
			text.WriteString(tb.Text)
		}
	}
	raw := extractJSON(text.String())
	if raw == "" {
		return model.RouteAIPlan{}, fmt.Errorf("模型未返回 JSON")
	}
	var plan model.RouteAIPlan
	if err := json.Unmarshal([]byte(raw), &plan); err != nil {
		return model.RouteAIPlan{}, fmt.Errorf("解析模型 JSON: %w", err)
	}
	plan.GeneratedBy = e.ProviderName()
	return plan, nil
}

// sanitizeRoutePlan 把模型输出收敛到真实地点与合法交通方式，避免幻觉进入地图和数据库。
func sanitizeRoutePlan(plan model.RouteAIPlan, req model.RouteAIRequest) model.RouteAIPlan {
	nameSet := map[string]bool{}
	for _, p := range req.Waypoints {
		nameSet[p.Name] = true
	}
	ordered := make([]string, 0, len(req.Waypoints))
	seen := map[string]bool{}
	for _, name := range plan.Order {
		name = strings.TrimSpace(name)
		if nameSet[name] && !seen[name] {
			ordered = append(ordered, name)
			seen[name] = true
		}
	}
	for _, p := range req.Waypoints {
		if !seen[p.Name] {
			ordered = append(ordered, p.Name)
			seen[p.Name] = true
		}
	}
	plan.Order = ordered
	if !routeModes[plan.SuggestedMode] {
		if req.Mode == "auto" {
			plan.SuggestedMode = fallbackAutoMode(req)
		} else {
			plan.SuggestedMode = req.Mode
		}
	}
	if !routeModes[plan.SuggestedMode] {
		plan.SuggestedMode = "walking"
	}

	suggestions := make([]model.RouteSuggestion, 0, 4)
	for _, s := range plan.Suggestions {
		if len(suggestions) >= 4 {
			break
		}
		s.Label = strings.TrimSpace(s.Label)
		s.Description = strings.TrimSpace(s.Description)
		if s.Label == "" || s.Description == "" {
			continue
		}
		if s.ID == "" {
			s.ID = fmt.Sprintf("suggestion-%d", len(suggestions)+1)
		}
		if s.Mode != "" && !routeModes[s.Mode] {
			s.Mode = ""
		}
		prefs := make([]string, 0, len(s.Preferences))
		for _, p := range s.Preferences {
			if routePreferences[p] {
				prefs = append(prefs, p)
			}
		}
		s.Preferences = prefs
		suggestions = append(suggestions, s)
	}
	plan.Suggestions = suggestions
	if len(plan.Tips) > 5 {
		plan.Tips = plan.Tips[:5]
	}
	return plan
}

// fallbackAutoMode 在模型没有返回具体交通方式时，按地点间距和偏好给出确定性选择。
func fallbackAutoMode(req model.RouteAIRequest) string {
	totalMeters := 0.0
	for i := 1; i < len(req.Waypoints); i++ {
		totalMeters += geo.Haversine(
			req.Waypoints[i-1].Lat, req.Waypoints[i-1].Lng,
			req.Waypoints[i].Lat, req.Waypoints[i].Lng,
		)
	}
	return recommendMode(totalMeters/1000, req.Preferences, req.Note, "walking")
}

func routeModeLabel(mode string) string {
	if label, ok := routeModeLabels[mode]; ok {
		return label
	}
	return "未指定"
}

func budgetText(budget float64) string {
	if budget <= 0 {
		return "未设置"
	}
	return fmt.Sprintf("%.0f 元人民币（仅市内交通与门票参考）", budget)
}

// BuildBuiltinRoutePlan 不依赖模型，根据地理距离和偏好生成可用的路线建议。
func BuildBuiltinRoutePlan(req model.RouteAIRequest) model.RouteAIPlan {
	points := make([]model.Waypoint, len(req.Waypoints))
	copy(points, req.Waypoints)
	optimized := geo.OptimizeOrder(points)
	order := make([]string, 0, len(optimized))
	totalMeters := 0.0
	for i, p := range optimized {
		order = append(order, p.Name)
		if i > 0 {
			totalMeters += geo.Haversine(optimized[i-1].Lat, optimized[i-1].Lng, p.Lat, p.Lng)
		}
	}
	totalKM := totalMeters / 1000
	mode := req.Mode
	if !routeModes[mode] {
		mode = "walking"
	}

	suggestedMode := recommendMode(totalKM, req.Preferences, req.Note, mode)
	city := req.City
	if city == "" && len(optimized) > 0 {
		city = optimized[0].Name
	}

	preferenceText := "按地理顺序串联"
	if len(req.Preferences) > 0 {
		labels := make([]string, 0, len(req.Preferences))
		for _, p := range req.Preferences {
			labels = append(labels, preferenceLabel(p))
		}
		preferenceText = "优先照顾「" + strings.Join(labels, "、") + "」"
	}

	plan := model.RouteAIPlan{
		Title: fmt.Sprintf("%s · %s顺路线", orDefault(city, "今日"), routeModeLabel(suggestedMode)),
		Summary: fmt.Sprintf("把 %d 个地点按顺路方向串起来，预计直线跨度约 %.1f 公里；%s。推荐以%s为主，减少折返。",
			len(optimized), totalKM, preferenceText, routeModeLabel(suggestedMode)),
		Strategy:      fmt.Sprintf("固定第一站，后续按最近邻 + 折返修正排序；%s", routeModeLabel(suggestedMode)),
		Order:         order,
		SuggestedMode: suggestedMode,
		GeneratedBy:   "builtin",
		Suggestions: []model.RouteSuggestion{
			{
				ID:          "budget",
				Label:       "省钱路线",
				Description: "能走则走、跨区用公交或地铁，把打车留给最后一段。",
				Tradeoff:    "比打车多花约 20-40 分钟",
				Mode:        "bus",
				Preferences: []string{"budget"},
			},
			{
				ID:          "time",
				Label:       "省时间路线",
				Description: "点与点之间直接打车，跨区走快速路，把时间留给景点。",
				Tradeoff:    "交通花费更高，高峰期可能堵车",
				Mode:        "taxi",
				Preferences: []string{"time"},
			},
			{
				ID:          "less-walk",
				Label:       "少走路路线",
				Description: "把步行控制在园区内部，长距离段用打车接驳。",
				Tradeoff:    "需要频繁上下车",
				Mode:        "taxi",
				Preferences: []string{"less-walk"},
			},
			{
				ID:          "photo",
				Label:       "拍照出片路线",
				Description: "把户外机位放在日落前一小时，正午安排室内或用餐。",
				Tradeoff:    "行程需要围绕光线调整",
				Mode:        "walking",
				Preferences: []string{"photo"},
			},
		},
		Tips: []string{
			"点击地图上的编号标记可以查看地点详情并复制地址，在高德地图里直接导航。",
			"出发前 30 分钟查看实时路况；遇到拥堵，把相邻两个点对调通常更省时。",
			"需要预约的景点尽量排在前半段，避免闭馆或约满影响后面行程。",
			fmt.Sprintf("当前推荐交通方式为%s；如遇下雨或带娃出行，可切换到打车方案。", routeModeLabel(suggestedMode)),
		},
	}
	if req.Budget > 0 {
		plan.Tips = append(plan.Tips, fmt.Sprintf("预算 %.0f 元，建议预留 15%% 作为临时打车与门票浮动。", req.Budget))
	}
	return plan
}

func recommendMode(totalKM float64, preferences []string, note, fallback string) string {
	has := func(p string) bool {
		for _, item := range preferences {
			if item == p {
				return true
			}
		}
		return false
	}
	if strings.Contains(note, "岛") || strings.Contains(note, "船") {
		return "boat"
	}
	if totalKM > 300 {
		return "flight"
	}
	if totalKM > 80 {
		return "car"
	}
	if has("less-walk") || has("family") {
		return "taxi"
	}
	if has("time") {
		if totalKM > 3 {
			return "taxi"
		}
		return "walking"
	}
	if has("budget") {
		if totalKM > 6 {
			return "bus"
		}
		return "walking"
	}
	if totalKM > 20 {
		return "car"
	}
	if totalKM > 5 {
		return "cycling"
	}
	if fallback == "bus" || fallback == "transit" {
		return "bus"
	}
	return "walking"
}

func preferenceLabel(id string) string {
	switch id {
	case "budget":
		return "省钱"
	case "time":
		return "省时间"
	case "less-walk":
		return "少走路"
	case "photo":
		return "拍照出片"
	case "family":
		return "亲子友好"
	case "relaxed":
		return "轻松慢游"
	default:
		return id
	}
}
