package server

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"photrail/internal/model"
	"photrail/internal/store"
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
	Gender            *string `json:"gender"`
	HomeCity          *string `json:"homeCity"`
	AvatarURL         *string `json:"avatarUrl"`
	WatermarkTemplate *string `json:"watermarkTemplate"`
	WatermarkEnabled  *bool   `json:"watermarkEnabled"`
	// CameraBrand 空字符串表示「无品牌」（默认值）；nil 表示本次不改。
	CameraBrand       *string `json:"cameraBrand"`
	FollowListsPublic *bool   `json:"followListsPublic"`
	FootprintsPublic  *bool   `json:"footprintsPublic"`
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
	if req.Gender != nil {
		// 空字符串表示「未设置」，允许用户清除性别；其它取值只接受 male / female。
		// 不做大小写与首尾空格纠正：'MALE' / ' male' 这类近似值一律 400，避免脏值进库。
		if !validGender(*req.Gender) {
			fail(c, http.StatusBadRequest, "invalid_gender", "性别只能选择男或女")
			return
		}
	}
	if req.WatermarkTemplate != nil && !validWatermark(*req.WatermarkTemplate) {
		fail(c, http.StatusBadRequest, "invalid_watermark", "不支持的水印模版")
		return
	}
	// 相机品牌同样走枚举白名单：空字符串是合法的「无品牌」，大小写 / 空格偏差一律拒绝。
	if req.CameraBrand != nil && !validCameraBrand(*req.CameraBrand) {
		fail(c, http.StatusBadRequest, "invalid_camera_brand", "不支持的相机品牌")
		return
	}
	if req.AvatarURL != nil {
		v := strings.TrimSpace(*req.AvatarURL)
		req.AvatarURL = &v
	}

	user, err := s.store.UpdateProfile(c.Request.Context(), currentUserID(c), store.ProfileUpdate{
		DisplayName:       req.DisplayName,
		Bio:               req.Bio,
		Gender:            req.Gender,
		HomeCity:          req.HomeCity,
		AvatarURL:         req.AvatarURL,
		WatermarkTemplate: req.WatermarkTemplate,
		WatermarkEnabled:  req.WatermarkEnabled,
		CameraBrand:       req.CameraBrand,
		FollowListsPublic: req.FollowListsPublic,
		FootprintsPublic:  req.FootprintsPublic,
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

func (s *Server) listFollowers(c *gin.Context) { s.listFollows(c, false) }

func (s *Server) listFollowing(c *gin.Context) { s.listFollows(c, true) }

func (s *Server) listFollows(c *gin.Context, following bool) {
	user, err := s.store.GetUserByUsername(c.Request.Context(), c.Param("username"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取用户失败")
		return
	}
	if user == nil {
		fail(c, http.StatusNotFound, "not_found", "用户不存在")
		return
	}
	// 只有本人，或对方主动公开了粉丝/关注列表时，才允许查看。
	if user.ID != currentUserID(c) && !user.FollowListsPublic {
		fail(c, http.StatusForbidden, "follow_lists_private", "对方没有公开粉丝与关注列表")
		return
	}
	users, err := s.store.ListFollows(c.Request.Context(), user.ID, viewerUUID(c), following, 100)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取列表失败")
		return
	}
	items := make([]*model.User, 0, len(users))
	for i := range users {
		items = append(items, publicUser(&users[i]))
	}
	ok(c, gin.H{"items": items})
}

// getFootprints 返回用户的公开足迹地图。本人始终可以查看（含私人手记），
// 其他人只有在用户开启「公开我的足迹」后才能访问。
func (s *Server) getFootprints(c *gin.Context) {
	user, err := s.store.GetUserByUsername(c.Request.Context(), c.Param("username"))
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取用户失败")
		return
	}
	if user == nil {
		fail(c, http.StatusNotFound, "not_found", "用户不存在")
		return
	}
	isOwner := currentUserID(c) == user.ID
	if !isOwner && !user.FootprintsPublic {
		fail(c, http.StatusForbidden, "footprints_private", "对方没有公开足迹地图")
		return
	}

	items, stats, err := s.store.ListFootprints(c.Request.Context(), user.ID, isOwner)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "获取足迹失败")
		return
	}
	ok(c, gin.H{
		"user":             publicUser(user),
		"isOwner":          isOwner,
		"footprintsPublic": user.FootprintsPublic,
		"stats":            stats,
		"items":            items,
	})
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
