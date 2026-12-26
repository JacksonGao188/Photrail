package geo

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"photrail/internal/model"
)

const earthRadius = 6371000.0

func Haversine(lat1, lng1, lat2, lng2 float64) float64 {
	rad := math.Pi / 180
	dLat := (lat2 - lat1) * rad
	dLng := (lng2 - lng1) * rad
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * earthRadius * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}

// OptimizeOrder 使用最近邻构造 + 2-opt 改进，返回更顺路的途经顺序（固定起点）。
func OptimizeOrder(points []model.Waypoint) []model.Waypoint {
	n := len(points)
	if n < 3 {
		out := make([]model.Waypoint, n)
		copy(out, points)
		return out
	}
	remaining := make([]int, 0, n-1)
	for i := 1; i < n; i++ {
		remaining = append(remaining, i)
	}
	order := []int{0}
	cur := 0
	for len(remaining) > 0 {
		bestIdx, bestDist := 0, math.MaxFloat64
		for i, idx := range remaining {
			d := Haversine(points[cur].Lat, points[cur].Lng, points[idx].Lat, points[idx].Lng)
			if d < bestDist {
				bestDist = d
				bestIdx = i
			}
		}
		cur = remaining[bestIdx]
		order = append(order, cur)
		remaining = append(remaining[:bestIdx], remaining[bestIdx+1:]...)
	}

	improved := true
	for improved {
		improved = false
		for i := 1; i < len(order)-1; i++ {
			for j := i + 1; j < len(order); j++ {
				a, b := order[i-1], order[i]
				c := order[j]
				var d int
				if j+1 < len(order) {
					d = order[j+1]
				}
				before := Haversine(points[a].Lat, points[a].Lng, points[b].Lat, points[b].Lng)
				after := Haversine(points[c].Lat, points[c].Lng, points[b].Lat, points[b].Lng)
				if d != 0 {
					before += Haversine(points[c].Lat, points[c].Lng, points[d].Lat, points[d].Lng)
					after += Haversine(points[a].Lat, points[a].Lng, points[d].Lat, points[d].Lng)
				}
				if after+1 < before {
					for l, r := i, j; l < r; l, r = l+1, r-1 {
						order[l], order[r] = order[r], order[l]
					}
					improved = true
				}
			}
		}
	}

	out := make([]model.Waypoint, 0, n)
	for _, idx := range order {
		out = append(out, points[idx])
	}
	return out
}

type Planner struct {
	AMapKey string
	client  *http.Client
}

func NewPlanner(amapKey string) *Planner {
	return &Planner{AMapKey: amapKey, client: &http.Client{Timeout: 12 * time.Second}}
}

type modeProfile struct {
	Label  string
	Factor float64
	Speed  float64 // km/h
}

var modeProfiles = map[string]modeProfile{
	"walking":    {Label: "步行", Factor: 1.2, Speed: 4.5},
	"cycling":    {Label: "骑行", Factor: 1.25, Speed: 15},
	"motorcycle": {Label: "摩托车", Factor: 1.3, Speed: 40},
	"taxi":       {Label: "打车", Factor: 1.4, Speed: 45},
	"car":        {Label: "自驾", Factor: 1.4, Speed: 45},
	"bus":        {Label: "公交", Factor: 1.45, Speed: 20},
	"boat":       {Label: "坐船", Factor: 1.15, Speed: 25},
	"flight":     {Label: "飞机", Factor: 1.05, Speed: 700},
	"driving":    {Label: "自驾", Factor: 1.4, Speed: 45},
	"transit":    {Label: "公共交通", Factor: 1.45, Speed: 20},
}

func modeLabel(mode string) string {
	if profile, ok := modeProfiles[mode]; ok {
		return profile.Label
	}
	return "驾车"
}

func modeProfileFor(mode string) modeProfile {
	if profile, ok := modeProfiles[mode]; ok {
		return profile
	}
	return modeProfiles["car"]
}

// Plan 根据用户选择的交通方式规划路线，并返回分段距离/耗时。
// 高德支持的方式优先调用真实路径；坐船、飞机等无道路方式使用直线距离估算。
func (p *Planner) Plan(ctx context.Context, city string, waypoints []model.Waypoint, mode string, optimize bool) (model.RoutePlan, error) {
	points := make([]model.Waypoint, len(waypoints))
	copy(points, waypoints)
	if optimize {
		points = OptimizeOrder(points)
	}
	plan := model.RoutePlan{Waypoints: points, Mode: mode}

	if p.AMapKey != "" && len(points) >= 2 && amapDirectionMode(mode) != "" {
		if polyline, distance, duration, segments, err := p.amapRoute(ctx, city, points, mode); err == nil {
			plan.Polyline = polyline
			plan.DistanceMeters = distance
			plan.DurationSeconds = duration
			plan.Segments = segments
			plan.Summary = fmt.Sprintf("高德路线规划 · %d 个途经点 · %s", len(points), modeLabel(mode))
			return plan, nil
		}
	}

	return localPlan(points, mode), nil
}

func localPlan(points []model.Waypoint, mode string) model.RoutePlan {
	profile := modeProfileFor(mode)
	totalDistance := 0.0
	pieces := make([]string, 0, len(points))
	segments := make([]model.RouteSegment, 0, len(points)-1)
	for i, pt := range points {
		pieces = append(pieces, fmt.Sprintf("%.6f,%.6f", pt.Lng, pt.Lat))
		if i == 0 {
			continue
		}
		legDistance := Haversine(points[i-1].Lat, points[i-1].Lng, pt.Lat, pt.Lng) * profile.Factor
		legDuration := int(legDistance / 1000 / profile.Speed * 3600)
		if legDuration < 60 {
			legDuration = 60
		}
		totalDistance += legDistance
		segments = append(segments, model.RouteSegment{
			From:            points[i-1].Name,
			To:              pt.Name,
			Mode:            mode,
			DistanceMeters:  int(legDistance),
			DurationSeconds: legDuration,
			Note:            "按直线距离估算",
		})
	}
	distance := int(totalDistance)
	duration := 0
	for _, segment := range segments {
		duration += segment.DurationSeconds
	}
	return model.RoutePlan{
		Mode:            mode,
		Waypoints:       points,
		Polyline:        strings.Join(pieces, ";"),
		DistanceMeters:  distance,
		DurationSeconds: duration,
		Segments:        segments,
		Summary:         fmt.Sprintf("%d 个途经点 · %s · 直线距离估算，实际以导航为准", len(points), profile.Label),
	}
}

func amapDirectionMode(mode string) string {
	switch mode {
	case "walking":
		return "walking"
	case "cycling":
		return "bicycling"
	case "bus", "transit":
		return "transit"
	case "motorcycle", "taxi", "car", "driving":
		return "driving"
	default:
		return ""
	}
}

// amapBicyclingLeg 使用高德 v4 骑行接口（v3 已不提供骑行规划）。
func (p *Planner) amapBicyclingLeg(ctx context.Context, origin, dest string) (string, int, int, error) {
	q := url.Values{}
	q.Set("key", p.AMapKey)
	q.Set("origin", origin)
	q.Set("destination", dest)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		"https://restapi.amap.com/v4/direction/bicycling?"+q.Encode(), nil)
	if err != nil {
		return "", 0, 0, err
	}
	resp, err := p.client.Do(req)
	if err != nil {
		return "", 0, 0, err
	}
	defer resp.Body.Close()
	var payload struct {
		ErrCode int    `json:"errcode"`
		ErrMsg  string `json:"errmsg"`
		Data    struct {
			Paths []struct {
				Distance int `json:"distance"`
				Duration int `json:"duration"`
				Steps    []struct {
					Polyline string `json:"polyline"`
				} `json:"steps"`
			} `json:"paths"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return "", 0, 0, err
	}
	if payload.ErrCode != 0 || len(payload.Data.Paths) == 0 {
		return "", 0, 0, fmt.Errorf("amap bicycling: %s", payload.ErrMsg)
	}
	path := payload.Data.Paths[0]
	parts := make([]string, 0, len(path.Steps))
	for _, step := range path.Steps {
		if step.Polyline != "" {
			parts = append(parts, step.Polyline)
		}
	}
	if len(parts) == 0 {
		return "", 0, 0, fmt.Errorf("amap bicycling: empty polyline")
	}
	return strings.Join(parts, ";"), path.Distance, path.Duration, nil
}

func (p *Planner) amapRoute(ctx context.Context, city string, points []model.Waypoint, mode string) (string, int, int, []model.RouteSegment, error) {
	var polyline strings.Builder
	totalDistance, totalDuration := 0, 0
	segments := make([]model.RouteSegment, 0, len(points)-1)
	direction := amapDirectionMode(mode)
	endpoint := "https://restapi.amap.com/v3/direction/" + direction
	if direction == "transit" {
		endpoint = "https://restapi.amap.com/v3/direction/transit/integrated"
	}
	for i := 1; i < len(points); i++ {
		origin := fmt.Sprintf("%.6f,%.6f", points[i-1].Lng, points[i-1].Lat)
		dest := fmt.Sprintf("%.6f,%.6f", points[i].Lng, points[i].Lat)
		if direction == "bicycling" {
			legPolyline, legDistance, legDuration, err := p.amapBicyclingLeg(ctx, origin, dest)
			if err != nil {
				return "", 0, 0, nil, err
			}
			if polyline.Len() > 0 {
				polyline.WriteString(";")
			}
			polyline.WriteString(legPolyline)
			totalDistance += legDistance
			totalDuration += legDuration
			segments = append(segments, model.RouteSegment{
				From:            points[i-1].Name,
				To:              points[i].Name,
				Mode:            mode,
				DistanceMeters:  legDistance,
				DurationSeconds: legDuration,
				Note:            "高德实测",
			})
			continue
		}
		q := url.Values{}
		q.Set("key", p.AMapKey)
		q.Set("origin", origin)
		q.Set("destination", dest)
		if direction == "transit" {
			// 公交/地铁规划必须携带城市；没有取到城市时交给直线估算兜底
			if strings.TrimSpace(city) == "" {
				return "", 0, 0, nil, fmt.Errorf("transit route requires city")
			}
			q.Set("city", city)
			q.Set("cityd", city)
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+"?"+q.Encode(), nil)
		if err != nil {
			return "", 0, 0, nil, err
		}
		resp, err := p.client.Do(req)
		if err != nil {
			return "", 0, 0, nil, err
		}
		var payload struct {
			Status string `json:"status"`
			Info   string `json:"info"`
			Route  struct {
				Paths []struct {
					Distance string `json:"distance"`
					Duration string `json:"duration"`
					Steps    []struct {
						Polyline string `json:"polyline"`
					} `json:"steps"`
				} `json:"paths"`
			} `json:"route"`
		}
		decodeErr := json.NewDecoder(resp.Body).Decode(&payload)
		resp.Body.Close()
		if decodeErr != nil {
			return "", 0, 0, nil, decodeErr
		}
		if payload.Status != "1" || len(payload.Route.Paths) == 0 {
			return "", 0, 0, nil, fmt.Errorf("amap: %s", payload.Info)
		}
		path := payload.Route.Paths[0]
		for _, step := range path.Steps {
			if step.Polyline == "" {
				continue
			}
			if polyline.Len() > 0 {
				polyline.WriteString(";")
			}
			polyline.WriteString(step.Polyline)
		}
		d, _ := strconv.Atoi(path.Distance)
		dur, _ := strconv.Atoi(path.Duration)
		totalDistance += d
		totalDuration += dur
		segments = append(segments, model.RouteSegment{
			From:            points[i-1].Name,
			To:              points[i].Name,
			Mode:            mode,
			DistanceMeters:  d,
			DurationSeconds: dur,
			Note:            "高德实测",
		})
	}
	if polyline.Len() == 0 {
		return "", 0, 0, nil, fmt.Errorf("empty polyline")
	}
	return polyline.String(), totalDistance, totalDuration, segments, nil
}
