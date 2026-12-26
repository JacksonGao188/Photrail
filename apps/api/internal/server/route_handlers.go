package server

import (
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"photrail/internal/geo"
	"photrail/internal/model"
)

type routeRequest struct {
	City        string           `json:"city"`
	Title       string           `json:"title"`
	Waypoints   []model.Waypoint `json:"waypoints"`
	Mode        string           `json:"mode"`
	Optimize    bool             `json:"optimize"`
	Preferences []string         `json:"preferences"`
	Budget      float64          `json:"budget"`
	Note        string           `json:"note"`
}

var validRouteModes = map[string]bool{
	"auto":    true,
	"walking": true, "cycling": true, "motorcycle": true, "taxi": true,
	"car": true, "bus": true, "boat": true, "flight": true,
	"driving": true, "transit": true,
}

var validRoutePreferences = map[string]bool{
	"budget": true, "time": true, "less-walk": true,
	"photo": true, "family": true, "relaxed": true,
}

func validateRoute(req *routeRequest) string {
	req.City = strings.TrimSpace(req.City)
	req.Title = strings.TrimSpace(req.Title)
	req.Note = strings.TrimSpace(req.Note)
	if req.Mode == "" {
		req.Mode = "walking"
	}
	if !validRouteModes[req.Mode] {
		return "出行方式无效"
	}
	if len(req.Waypoints) < 2 {
		return "请至少选择 2 个地点"
	}
	if len(req.Waypoints) > 12 {
		return "单次最多规划 12 个地点"
	}
	for i := range req.Waypoints {
		req.Waypoints[i].Name = strings.TrimSpace(req.Waypoints[i].Name)
		req.Waypoints[i].Address = strings.TrimSpace(req.Waypoints[i].Address)
		if req.Waypoints[i].Name == "" {
			req.Waypoints[i].Name = fmt.Sprintf("途经点 %d", i+1)
		}
		lat, lng := req.Waypoints[i].Lat, req.Waypoints[i].Lng
		if math.IsNaN(lat) || math.IsNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
			return "地点坐标无效"
		}
	}
	if req.Budget < 0 {
		return "预算不能为负数"
	}
	if len([]rune(req.Note)) > 300 {
		return "备注请控制在 300 字以内"
	}
	prefs := make([]string, 0, len(req.Preferences))
	seen := map[string]bool{}
	for _, p := range req.Preferences {
		if !validRoutePreferences[p] || seen[p] {
			continue
		}
		seen[p] = true
		prefs = append(prefs, p)
	}
	req.Preferences = prefs
	return ""
}

func (s *Server) planRoute(c *gin.Context) {
	var req routeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "路线请求格式有误")
		return
	}
	if msg := validateRoute(&req); msg != "" {
		fail(c, http.StatusBadRequest, "bad_request", msg)
		return
	}

	aiPlan := s.ai.PlanRoute(c.Request.Context(), model.RouteAIRequest{
		City:        req.City,
		Mode:        req.Mode,
		Waypoints:   req.Waypoints,
		Preferences: req.Preferences,
		Budget:      req.Budget,
		Note:        req.Note,
	})
	points := req.Waypoints
	if req.Optimize {
		points = reorderWaypoints(req.Waypoints, aiPlan.Order)
	}

	routeMode := req.Mode
	if routeMode == "auto" {
		routeMode = resolveAutoMode(aiPlan.SuggestedMode, points)
	}

	plan, err := s.planner.Plan(c.Request.Context(), req.City, points, routeMode, false)
	if err != nil {
		fail(c, http.StatusBadGateway, "route_failed", "路线规划失败，请稍后重试")
		return
	}
	plan.Title = firstNonEmpty(req.Title, aiPlan.Title, defaultRouteTitle(req.City, plan.Waypoints))
	plan.City = req.City
	plan.Summary = firstNonEmpty(aiPlan.Summary, plan.Summary)
	plan.AIMode = req.Mode == "auto"
	plan.SuggestedMode = aiPlan.SuggestedMode
	plan.Strategy = aiPlan.Strategy
	plan.Suggestions = aiPlan.Suggestions
	plan.Tips = aiPlan.Tips
	plan.GeneratedBy = aiPlan.GeneratedBy
	ok(c, gin.H{"route": plan})
}

// resolveAutoMode 把“AI 决策”落成一个具体交通方式；模型建议不可用时按总跨度兜底。
func resolveAutoMode(suggested string, points []model.Waypoint) string {
	if suggested != "" && suggested != "auto" && validRouteModes[suggested] {
		return suggested
	}
	totalKM := 0.0
	for i := 1; i < len(points); i++ {
		totalKM += geo.Haversine(
			points[i-1].Lat, points[i-1].Lng,
			points[i].Lat, points[i].Lng,
		) / 1000
	}
	switch {
	case totalKM > 300:
		return "flight"
	case totalKM > 20:
		return "car"
	case totalKM > 5:
		return "cycling"
	default:
		return "walking"
	}
}

// reorderWaypoints 按 AI 推荐的名称顺序重排；缺失或重复的坐标保持原顺序补在末尾。
func reorderWaypoints(points []model.Waypoint, order []string) []model.Waypoint {
	byName := make(map[string]model.Waypoint, len(points))
	for _, p := range points {
		byName[p.Name] = p
	}
	out := make([]model.Waypoint, 0, len(points))
	used := map[string]bool{}
	for _, name := range order {
		if p, ok := byName[name]; ok && !used[name] {
			out = append(out, p)
			used[name] = true
		}
	}
	for _, p := range points {
		if !used[p.Name] {
			out = append(out, p)
			used[p.Name] = true
		}
	}
	return out
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

func defaultRouteTitle(city string, points []model.Waypoint) string {
	if city == "" && len(points) > 0 {
		city = points[0].Name
	}
	if city == "" {
		city = "一日"
	}
	return fmt.Sprintf("%s · %d 点路线", city, len(points))
}

type saveRouteRequest struct {
	Title           string                  `json:"title"`
	City            string                  `json:"city"`
	Mode            string                  `json:"mode"`
	AIMode          bool                    `json:"aiMode"`
	Waypoints       []model.Waypoint        `json:"waypoints"`
	Polyline        string                  `json:"polyline"`
	DistanceMeters  int                     `json:"distanceMeters"`
	DurationSeconds int                     `json:"durationSeconds"`
	Summary         string                  `json:"summary"`
	SuggestedMode   string                  `json:"suggestedMode"`
	Strategy        string                  `json:"strategy"`
	Suggestions     []model.RouteSuggestion `json:"suggestions"`
	Segments        []model.RouteSegment    `json:"segments"`
	Tips            []string                `json:"tips"`
	GeneratedBy     string                  `json:"generatedBy"`
	Visibility      string                  `json:"visibility"`
}

func (s *Server) saveRoute(c *gin.Context) {
	var req saveRouteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "路线格式有误")
		return
	}
	base := routeRequest{City: req.City, Title: req.Title, Waypoints: req.Waypoints, Mode: req.Mode}
	if msg := validateRoute(&base); msg != "" {
		fail(c, http.StatusBadRequest, "bad_request", msg)
		return
	}
	if req.Visibility != "private" {
		req.Visibility = "public"
	}
	if req.SuggestedMode != "" && !validRouteModes[req.SuggestedMode] {
		req.SuggestedMode = ""
	}
	if len(req.Suggestions) > 6 {
		req.Suggestions = req.Suggestions[:6]
	}
	for i := range req.Suggestions {
		if req.Suggestions[i].Mode != "" && !validRouteModes[req.Suggestions[i].Mode] {
			req.Suggestions[i].Mode = ""
		}
	}
	if len(req.Tips) > 8 {
		req.Tips = req.Tips[:8]
	}
	plan := model.RoutePlan{
		Title:           base.Title,
		City:            base.City,
		Mode:            base.Mode,
		AIMode:          req.AIMode,
		Waypoints:       base.Waypoints,
		Polyline:        req.Polyline,
		DistanceMeters:  req.DistanceMeters,
		DurationSeconds: req.DurationSeconds,
		Summary:         strings.TrimSpace(req.Summary),
		SuggestedMode:   req.SuggestedMode,
		Strategy:        strings.TrimSpace(req.Strategy),
		Suggestions:     req.Suggestions,
		Segments:        req.Segments,
		Tips:            req.Tips,
		GeneratedBy:     req.GeneratedBy,
	}
	if plan.Title == "" {
		plan.Title = defaultRouteTitle(plan.City, plan.Waypoints)
	}
	if plan.DistanceMeters < 0 || plan.DurationSeconds < 0 {
		fail(c, http.StatusBadRequest, "bad_request", "路线数据无效")
		return
	}
	if plan.Polyline == "" {
		plan.Polyline = buildStraightPolyline(plan.Waypoints)
	}

	route, post, err := s.store.CreateRouteWithPost(c.Request.Context(), currentUserID(c), plan, req.Visibility)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "保存路线失败")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"route": route, "post": post})
}

func buildStraightPolyline(points []model.Waypoint) string {
	parts := make([]string, 0, len(points))
	for _, p := range points {
		parts = append(parts, fmt.Sprintf("%.6f,%.6f", p.Lng, p.Lat))
	}
	return strings.Join(parts, ";")
}

func (s *Server) listRoutes(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	routes, err := s.store.ListRoutes(c.Request.Context(), c.Query("username"), limit)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取路线失败")
		return
	}
	ok(c, gin.H{"items": routes})
}

func (s *Server) getRoute(c *gin.Context) {
	route, err := s.store.GetRoute(c.Request.Context(), c.Param("id"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取路线失败")
		return
	}
	if route == nil {
		fail(c, http.StatusNotFound, "not_found", "路线不存在")
		return
	}
	ok(c, gin.H{"route": route})
}
