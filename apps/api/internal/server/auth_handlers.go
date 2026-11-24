package server

import (
	"net/http"
	"net/mail"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"trailog/internal/auth"
	"trailog/internal/model"
	"trailog/internal/store"
)

var usernamePattern = regexp.MustCompile(`^[a-zA-Z0-9_]{3,20}$`)

type registerRequest struct {
	Email       string `json:"email"`
	Username    string `json:"username"`
	Password    string `json:"password"`
	DisplayName string `json:"displayName"`
	// Gender 可选：male（男）/ female（女），留空表示未设置
	Gender string `json:"gender"`
}

func (s *Server) register(c *gin.Context) {
	var req registerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "注册信息格式有误")
		return
	}
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	req.Username = strings.TrimSpace(req.Username)
	req.DisplayName = strings.TrimSpace(req.DisplayName)
	req.Gender = strings.ToLower(strings.TrimSpace(req.Gender))

	if _, err := mail.ParseAddress(req.Email); err != nil {
		fail(c, http.StatusBadRequest, "invalid_email", "请输入有效的邮箱地址")
		return
	}
	if !usernamePattern.MatchString(req.Username) {
		fail(c, http.StatusBadRequest, "invalid_username", "用户名需为 3-20 位字母、数字或下划线")
		return
	}
	if len(req.Password) < 6 {
		fail(c, http.StatusBadRequest, "weak_password", "密码至少需要 6 位")
		return
	}
	if req.DisplayName == "" {
		req.DisplayName = req.Username
	}
	if len([]rune(req.DisplayName)) > 24 {
		fail(c, http.StatusBadRequest, "invalid_display_name", "昵称不能超过 24 个字符")
		return
	}
	if !validGender(req.Gender) {
		fail(c, http.StatusBadRequest, "invalid_gender", "性别只能选择男或女")
		return
	}

	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "创建账号失败")
		return
	}
	user := &model.User{
		ID:                uuid.NewString(),
		Email:             req.Email,
		Username:          strings.ToLower(req.Username),
		PasswordHash:      hash,
		DisplayName:       req.DisplayName,
		Gender:            req.Gender,
		WatermarkTemplate: "classic",
		WatermarkEnabled:  true,
	}
	if err := s.store.CreateUser(c.Request.Context(), user); err != nil {
		if store.IsUniqueViolation(err) {
			fail(c, http.StatusConflict, "conflict", "该邮箱或用户名已被注册")
			return
		}
		fail(c, http.StatusInternalServerError, "internal", "创建账号失败")
		return
	}

	created, _ := s.store.GetUserByID(c.Request.Context(), user.ID)
	counts, _ := s.store.UserCounts(c.Request.Context(), user.ID)
	if created != nil {
		created.Email = user.Email
		created.Counts = counts
	}
	token, err := auth.IssueToken(s.cfg.JWTSecret, user.ID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "签发登录凭证失败")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"token": token, "user": created})
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *Server) login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "登录信息格式有误")
		return
	}
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	user, err := s.store.GetUserByEmail(c.Request.Context(), req.Email)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "登录失败")
		return
	}
	if user == nil || !auth.CheckPassword(user.PasswordHash, req.Password) {
		fail(c, http.StatusUnauthorized, "invalid_credentials", "邮箱或密码不正确")
		return
	}
	token, err := auth.IssueToken(s.cfg.JWTSecret, user.ID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "internal", "签发登录凭证失败")
		return
	}
	counts, _ := s.store.UserCounts(c.Request.Context(), user.ID)
	user.PasswordHash = ""
	user.Counts = counts
	ok(c, gin.H{"token": token, "user": user})
}

func (s *Server) me(c *gin.Context) {
	user, err := s.store.GetUserByID(c.Request.Context(), currentUserID(c))
	if err != nil || user == nil {
		fail(c, http.StatusUnauthorized, "unauthorized", "账号不存在")
		return
	}
	counts, _ := s.store.UserCounts(c.Request.Context(), user.ID)
	user.Counts = counts
	ok(c, gin.H{"user": user})
}
