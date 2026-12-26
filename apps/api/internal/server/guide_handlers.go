package server

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"photrail/internal/model"
)

type guideRequest struct {
	City         string   `json:"city"`
	Days         int      `json:"days"`
	Budget       float64  `json:"budget"`
	Interests    []string `json:"interests"`
	Pace         string   `json:"pace"`
	TravelerType string   `json:"travelerType"`
	ExtraNotes   string   `json:"extraNotes"`
}

const guideCachePrefix = "guide:v1:"

func (s *Server) generateGuide(c *gin.Context) {
	var req guideRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "请求格式有误")
		return
	}
	req.City = strings.TrimSpace(req.City)
	if req.City == "" {
		fail(c, http.StatusBadRequest, "bad_request", "请选择目的地城市")
		return
	}
	if req.Days < 1 || req.Days > 10 {
		fail(c, http.StatusBadRequest, "bad_request", "行程天数需在 1-10 天之间")
		return
	}
	if req.Budget < 0 || req.Budget > 1_000_000 {
		fail(c, http.StatusBadRequest, "bad_request", "预算金额无效")
		return
	}
	if req.Budget == 0 {
		req.Budget = float64(req.Days) * 800
	}
	if req.Pace == "" {
		req.Pace = "balanced"
	}
	if req.Pace != "relaxed" && req.Pace != "balanced" && req.Pace != "intense" {
		fail(c, http.StatusBadRequest, "bad_request", "旅行节奏无效")
		return
	}
	if req.TravelerType == "" {
		req.TravelerType = "solo"
	}
	req.Interests = trimAll(req.Interests)
	if len(req.Interests) > 5 {
		req.Interests = req.Interests[:5]
	}
	if len([]rune(req.ExtraNotes)) > 300 {
		fail(c, http.StatusBadRequest, "bad_request", "额外要求不能超过 300 字")
		return
	}

	userID := currentUserID(c)
	ctx := c.Request.Context()
	if count, limited := s.cache.IncrWindow(ctx, "ratelimit:guide:"+userID, time.Hour); limited && count > 30 {
		fail(c, http.StatusTooManyRequests, "rate_limited", "攻略生成频率过高，请稍后再试")
		return
	}

	pois, err := s.store.POIsByCity(ctx, req.City, 40)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "加载景点数据失败")
		return
	}
	if len(pois) == 0 {
		fail(c, http.StatusBadRequest, "no_poi", "该城市暂无景点数据，请选择其他目的地")
		return
	}

	cachePayload, _ := json.Marshal(req)
	sum := sha256.Sum256(cachePayload)
	cacheKey := guideCachePrefix + hex.EncodeToString(sum[:])

	var cached model.Guide
	if s.cache.GetJSON(ctx, cacheKey, &cached) {
		ok(c, gin.H{"guide": cached, "cached": true})
		return
	}

	genCtx, cancel := context.WithTimeout(ctx, 115*time.Second)
	defer cancel()
	guide, err := s.ai.Generate(genCtx, model.GuideRequest{
		City:         req.City,
		Days:         req.Days,
		Budget:       req.Budget,
		Interests:    req.Interests,
		Pace:         req.Pace,
		TravelerType: req.TravelerType,
		ExtraNotes:   req.ExtraNotes,
	}, pois)
	if err != nil {
		fail(c, http.StatusBadGateway, "ai_failed", err.Error())
		return
	}
	s.cache.SetJSON(ctx, cacheKey, guide, 30*time.Minute)
	ok(c, gin.H{"guide": guide, "cached": false})
}

type saveGuideRequest struct {
	Title       string             `json:"title"`
	City        string             `json:"city"`
	Days        int                `json:"days"`
	Budget      float64            `json:"budget"`
	Interests   []string           `json:"interests"`
	Content     model.GuideContent `json:"content"`
	GeneratedBy string             `json:"generatedBy"`
	Visibility  string             `json:"visibility"`
}

func (s *Server) saveGuide(c *gin.Context) {
	var req saveGuideRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "攻略格式有误")
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	req.City = strings.TrimSpace(req.City)
	if req.Title == "" || len([]rune(req.Title)) > 80 {
		fail(c, http.StatusBadRequest, "bad_request", "请填写攻略标题（80 字以内）")
		return
	}
	if req.City == "" || req.Days < 1 || req.Days > 10 || len(req.Content.Days) == 0 {
		fail(c, http.StatusBadRequest, "bad_request", "攻略内容不完整")
		return
	}
	if len(req.Content.Days) > 10 {
		fail(c, http.StatusBadRequest, "bad_request", "行程天数过多")
		return
	}
	for _, d := range req.Content.Days {
		if len(d.Items) > 8 {
			fail(c, http.StatusBadRequest, "bad_request", "单日行程站点过多")
			return
		}
	}
	if req.GeneratedBy != "claude" && req.GeneratedBy != "deepseek" && req.GeneratedBy != "builtin" {
		req.GeneratedBy = "builtin"
	}
	if req.Visibility != "private" {
		req.Visibility = "public"
	}
	if math.IsNaN(req.Budget) {
		req.Budget = 0
	}

	guide, post, err := s.store.CreateGuideWithPost(c.Request.Context(), currentUserID(c), model.Guide{
		Title:       req.Title,
		City:        req.City,
		Days:        req.Days,
		Budget:      req.Budget,
		Interests:   trimAll(req.Interests),
		Content:     req.Content,
		GeneratedBy: req.GeneratedBy,
	}, req.Visibility)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "保存攻略失败")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"guide": guide, "post": post})
}

func (s *Server) listGuides(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	guides, err := s.store.ListGuides(c.Request.Context(), c.Query("username"), c.Query("city"), limit)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取攻略失败")
		return
	}
	ok(c, gin.H{"items": guides})
}

func (s *Server) getGuide(c *gin.Context) {
	guide, err := s.store.GetGuide(c.Request.Context(), c.Param("id"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取攻略失败")
		return
	}
	if guide == nil {
		fail(c, http.StatusNotFound, "not_found", "攻略不存在")
		return
	}
	ok(c, gin.H{"guide": guide})
}
