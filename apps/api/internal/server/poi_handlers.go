package server

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"photrail/internal/store"
)

func (s *Server) listPOIs(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "60"))
	pois, err := s.store.ListPOIs(c.Request.Context(),
		strings.TrimSpace(c.Query("country")), strings.TrimSpace(c.Query("province")),
		strings.TrimSpace(c.Query("city")), strings.TrimSpace(c.Query("q")),
		strings.TrimSpace(c.Query("category")), limit)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取景点失败")
		return
	}
	ok(c, gin.H{"items": pois})
}

// listRegions 返回「国家 → 省/州 → 城市」三级树，发布页据此做级联选择。
func (s *Server) listRegions(c *gin.Context) {
	regions, err := s.store.Regions(c.Request.Context())
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取地区失败")
		return
	}
	ok(c, gin.H{"items": regions})
}

func (s *Server) getPOI(c *gin.Context) {
	poi, err := s.store.GetPOI(c.Request.Context(), c.Param("id"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取景点失败")
		return
	}
	if poi == nil {
		fail(c, http.StatusNotFound, "not_found", "景点不存在")
		return
	}
	ok(c, gin.H{"poi": poi})
}

func (s *Server) listCities(c *gin.Context) {
	cities, err := s.store.Cities(c.Request.Context())
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取城市失败")
		return
	}
	ok(c, gin.H{"items": cities})
}

func (s *Server) search(c *gin.Context) {
	q := strings.TrimSpace(c.Query("q"))
	if len([]rune(q)) < 1 {
		ok(c, gin.H{"posts": []any{}, "pois": []any{}})
		return
	}
	pois, err := s.store.SearchPOIs(c.Request.Context(), q, 12)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "搜索失败")
		return
	}
	posts, _, err := s.store.ListPosts(c.Request.Context(), store.ListPostsQuery{
		ViewerID: viewerUUID(c),
		Query:    q,
		Limit:    12,
	})
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "搜索失败")
		return
	}
	ok(c, gin.H{"posts": posts, "pois": pois})
}
