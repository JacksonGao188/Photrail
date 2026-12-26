package ai

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"photrail/internal/geo"
	"photrail/internal/model"
)

var timeSlots = []string{"09:00", "12:30", "15:30", "18:30"}

var categoryTips = map[string]string{
	"人文古迹": "建议提前在官方渠道预约，早上开门时段人最少，适合拍空镜。",
	"自然风光": "关注当天天气与能见度，清晨和日落前一小时光线最好。",
	"城市地标": "傍晚蓝调时刻最出片，可从对岸或高处取景。",
	"艺术街区": "工作日下午更安静，留意园区内的独立书店和小展。",
	"美食街区": "避开 12:00-13:00 高峰，先逛一圈再决定吃什么。",
	"博物馆":  "多数博物馆周一闭馆，记得携带身份证并提前预约。",
	"海岛":   "轮渡班次受天气影响，返程票建议提前购买。",
	"宗教":   "着装得体，殿内不要使用闪光灯，保持安静。",
}

func BuildBuiltinGuide(req model.GuideRequest, pois []model.POI) model.Guide {
	days := req.Days
	if days < 1 {
		days = 1
	}
	if days > 10 {
		days = 10
	}
	perDay := 3
	switch req.Pace {
	case "relaxed":
		perDay = 2
	case "intense":
		perDay = 4
	}

	candidates := rankPOIs(pois, req.Interests)
	used := map[string]bool{}
	daysOut := make([]model.GuideDay, 0, days)

	for d := 0; d < days; d++ {
		available := make([]model.POI, 0, len(candidates))
		for _, p := range candidates {
			if !used[p.ID] {
				available = append(available, p)
			}
		}
		if len(available) == 0 {
			// 景点不够时，允许重复但避免同一天重复
			for _, p := range candidates {
				available = append(available, p)
			}
		}
		if len(available) == 0 {
			break
		}
		anchor := available[0]
		remaining := available[1:]
		chosen := []model.POI{anchor}
		used[anchor.ID] = true
		sort.SliceStable(remaining, func(i, j int) bool {
			return geo.Haversine(anchor.Lat, anchor.Lng, remaining[i].Lat, remaining[i].Lng) <
				geo.Haversine(anchor.Lat, anchor.Lng, remaining[j].Lat, remaining[j].Lng)
		})
		for _, p := range remaining {
			if len(chosen) >= perDay {
				break
			}
			if used[p.ID] && len(candidates) > perDay {
				continue
			}
			chosen = append(chosen, p)
			used[p.ID] = true
		}

		items := make([]model.GuideItem, 0, len(chosen))
		for i, p := range chosen {
			slot := timeSlots[i%len(timeSlots)]
			if i >= len(timeSlots) {
				slot = "20:00"
			}
			items = append(items, model.GuideItem{
				Time:        slot,
				Title:       p.Name + " · " + p.Category,
				POIName:     p.Name,
				Lat:         p.Lat,
				Lng:         p.Lng,
				Description: describePOI(p),
				Cost:        p.TicketPrice,
				Tips:        tipFor(p),
				Category:    p.Category,
			})
		}
		daysOut = append(daysOut, model.GuideDay{
			Day:   d + 1,
			Theme: themeFor(chosen),
			Items: items,
		})
	}

	if len(daysOut) == 0 {
		return model.Guide{}
	}

	allUsed := map[string]bool{}
	for _, d := range daysOut {
		for _, it := range d.Items {
			allUsed[it.POIName] = true
		}
	}
	highlights := make([]string, 0, 4)
	for _, p := range candidates {
		if allUsed[p.Name] && len(highlights) < 4 {
			highlights = append(highlights, fmt.Sprintf("%s：%s", p.Name, shortText(p.Description, 34)))
		}
	}

	budget := req.Budget
	if budget <= 0 {
		budget = float64(days) * 800
	}
	summary := fmt.Sprintf("用 %d 天把%s走成一条有呼吸感的路线：以%s为线索，串联 %d 处目的地。节奏为「%s」，景点之间按地理距离排序，减少折返。",
		days, req.City, interestPhrase(req.Interests), len(allUsed), pacePhrase(req.Pace))

	return model.Guide{
		Title:       fmt.Sprintf("%s %d 日 · %s", req.City, days, titleTheme(req, candidates)),
		City:        req.City,
		Days:        days,
		Budget:      budget,
		Interests:   req.Interests,
		GeneratedBy: "builtin",
		Content: model.GuideContent{
			Summary:    summary,
			Highlights: highlights,
			Days:       daysOut,
			BudgetBreakdown: []model.BudgetItem{
				{Label: "住宿", Amount: roundTo(budget*0.32, 10), Note: fmt.Sprintf("%d 晚，建议住在交通枢纽附近", max(days-1, 1))},
				{Label: "餐饮", Amount: roundTo(budget*0.26, 10), Note: "含 2 次特色餐厅，其余随走随吃"},
				{Label: "门票与体验", Amount: roundTo(budget*0.16, 10), Note: "含预约制景点与一次在地体验"},
				{Label: "市内交通", Amount: roundTo(budget*0.14, 10), Note: "地铁 + 打车组合，跨区优先地铁"},
				{Label: "购物与其他", Amount: roundTo(budget*0.12, 10), Note: "预留机动预算"},
			},
			Packing: packingList(days),
			Tips: []string{
				fmt.Sprintf("此行共 %d 天，建议把需要预约的景点安排在前两天，避免行程后段约不上。", days),
				"每天出发前查看实时路况与天气，雨天把室内展馆与街区行程对调。",
				"用餐高峰在 12:00 和 18:00，可提前或延后 45 分钟错峰。",
				"照片建议使用清晨和日落前后各一小时的侧光，人物与建筑都更立体。",
				"预算为估算值，门票与交通以现场实际价格为准。",
			},
		},
	}
}

func rankPOIs(pois []model.POI, interests []string) []model.POI {
	interestSet := map[string]bool{}
	for _, i := range interests {
		interestSet[i] = true
	}
	scored := make([]model.POI, len(pois))
	copy(scored, pois)
	sort.SliceStable(scored, func(i, j int) bool {
		si := scorePOI(scored[i], interestSet)
		sj := scorePOI(scored[j], interestSet)
		if si == sj {
			return scored[i].Rating > scored[j].Rating
		}
		return si > sj
	})
	return scored
}

func scorePOI(p model.POI, interests map[string]bool) float64 {
	score := p.Rating
	if interests[p.Category] {
		score += 3
	}
	for _, tag := range p.Tags {
		if interests[tag] {
			score += 1.2
		}
	}
	if len(interests) == 0 {
		score += 0.4
	}
	return score
}

func describePOI(p model.POI) string {
	desc := strings.TrimSpace(p.Description)
	if desc == "" {
		desc = fmt.Sprintf("%s是%s极具代表性的%s，适合放慢脚步细细体会。", p.Name, p.City, p.Category)
	}
	if p.Rating > 0 {
		desc += fmt.Sprintf("（评分 %.1f）", p.Rating)
	}
	return desc
}

func tipFor(p model.POI) string {
	tip := categoryTips[p.Category]
	if tip == "" {
		tip = "建议预留 1.5-2 小时，穿舒适的鞋，随身带水。"
	}
	if p.OpeningHours != "" {
		tip = "开放时间 " + p.OpeningHours + "。" + tip
	}
	if p.BestSeason != "" {
		tip += "最佳季节：" + p.BestSeason + "。"
	}
	return tip
}

func themeFor(pois []model.POI) string {
	if len(pois) == 0 {
		return "城市漫游"
	}
	parts := make([]string, 0, 2)
	seen := map[string]bool{}
	for _, p := range pois {
		if len(parts) >= 2 || p.Category == "" || seen[p.Category] {
			continue
		}
		seen[p.Category] = true
		parts = append(parts, p.Category)
	}
	if len(parts) == 0 {
		return pois[0].Name
	}
	return strings.Join(parts, " × ")
}

func interestPhrase(interests []string) string {
	if len(interests) == 0 {
		return "经典地标与本地生活"
	}
	if len(interests) > 2 {
		interests = interests[:2]
	}
	return strings.Join(interests, "、")
}

func pacePhrase(pace string) string {
	switch pace {
	case "relaxed":
		return "松弛，每天留白"
	case "intense":
		return "暴走，尽量多打卡"
	default:
		return "均衡，张弛有度"
	}
}

func titleTheme(req model.GuideRequest, pois []model.POI) string {
	if len(pois) > 0 {
		return pois[0].Category + "之旅"
	}
	if len(req.Interests) > 0 {
		return req.Interests[0] + "之旅"
	}
	return "城市漫游"
}

func packingList(days int) []string {
	month := time.Now().Month()
	list := []string{"身份证 / 预约凭证", "充电宝与相机备用电池", "舒适步行鞋", "防晒霜与墨镜", "常用药品"}
	switch {
	case month <= 2 || month == 12:
		list = append(list, "保暖外套、围巾与手套", "润唇膏与保湿霜")
	case month >= 6 && month <= 8:
		list = append(list, "速干衣物与遮阳帽", "驱蚊液", "轻便雨具")
	default:
		list = append(list, "薄外套应对早晚温差", "折叠伞")
	}
	if days > 3 {
		list = append(list, "便携洗衣袋", "一双备用鞋")
	}
	return list
}

func roundTo(v, step float64) float64 {
	return math.Round(v/step) * step
}

func shortText(s string, n int) string {
	runes := []rune(s)
	if len(runes) <= n {
		return s
	}
	return string(runes[:n]) + "…"
}

func max(a, b int) int {
	if a > b {
		return a
	}
	return b
}
