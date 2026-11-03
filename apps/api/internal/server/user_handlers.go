package server

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"trailog/internal/store"
)

func (s *Server) getProfile(c *gin.Context) {
	user, err := s.store.GetUserByUsername(c.Request.Context(), c.Param("username"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取用户失败")
		return
	}
	if user == nil {
		fail(c, http.StatusNotFound, "not_found", "用户不存在")
		return
	}
	counts, _ := s.store.UserCounts(c.Request.Context(), user.ID)
	user.Counts = counts
	if viewer := currentUserID(c); viewer != "" && viewer != user.ID {
		if following, err := s.store.IsFollowing(c.Request.Context(), viewer, user.ID); err == nil {
			user.IsFollowing = following
		}
	}
	ok(c, gin.H{"user": publicUser(user)})
}

type updateProfileRequest struct {
	DisplayName       *string `json:"displayName"`
	Bio               *string `json:"bio"`
	HomeCity          *string `json:"homeCity"`
	AvatarURL         *string `json:"avatarUrl"`
	WatermarkTemplate *string `json:"watermarkTemplate"`
	WatermarkEnabled  *bool   `json:"watermarkEnabled"`
}

func (s *Server) updateProfile(c *gin.Context) {
	var req updateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "资料格式有误")
		return
	}
	if req.DisplayName != nil {
		v := strings.TrimSpace(*req.DisplayName)
		if v == "" || len([]rune(v)) > 24 {
			fail(c, http.StatusBadRequest, "invalid_display_name", "昵称需为 1-24 个字符")
			return
		}
		req.DisplayName = &v
	}
	if req.Bio != nil {
		v := strings.TrimSpace(*req.Bio)
		if len([]rune(v)) > 200 {
			fail(c, http.StatusBadRequest, "invalid_bio", "简介不能超过 200 个字符")
			return
		}
		req.Bio = &v
	}
	if req.WatermarkTemplate != nil && !validWatermark(*req.WatermarkTemplate) {
		fail(c, http.StatusBadRequest, "invalid_watermark", "不支持的水印模版")
		return
	}
	if req.AvatarURL != nil {
		v := strings.TrimSpace(*req.AvatarURL)
		req.AvatarURL = &v
	}

	user, err := s.store.UpdateProfile(c.Request.Context(), currentUserID(c), store.ProfileUpdate{
		DisplayName:       req.DisplayName,
		Bio:               req.Bio,
		HomeCity:          req.HomeCity,
		AvatarURL:         req.AvatarURL,
		WatermarkTemplate: req.WatermarkTemplate,
		WatermarkEnabled:  req.WatermarkEnabled,
	})
	if err != nil || user == nil {
		fail(c, http.StatusInternalServerError, "internal", "更新资料失败")
		return
	}
	counts, _ := s.store.UserCounts(c.Request.Context(), user.ID)
	user.Counts = counts
	ok(c, gin.H{"user": user})
}

func (s *Server) toggleFollow(c *gin.Context) {
	target, err := s.store.GetUserByUsername(c.Request.Context(), c.Param("username"))
	if err != nil || target == nil {
		fail(c, http.StatusNotFound, "not_found", "用户不存在")
		return
	}
	if target.ID == currentUserID(c) {
		fail(c, http.StatusBadRequest, "bad_request", "不能关注自己")
		return
	}
	following, err := s.store.ToggleFollow(c.Request.Context(), currentUserID(c), target.ID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "操作失败")
		return
	}
	counts, _ := s.store.UserCounts(c.Request.Context(), target.ID)
	ok(c, gin.H{"following": following, "counts": counts})
}

func (s *Server) myStats(c *gin.Context) {
	userID := currentUserID(c)
	counts, err := s.store.UserCounts(c.Request.Context(), userID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取统计失败")
		return
	}
	cities, _ := s.store.RecentCities(c.Request.Context(), userID)
	if cities == nil {
		cities = []string{}
	}
	ok(c, gin.H{"counts": counts, "cities": cities})
}
