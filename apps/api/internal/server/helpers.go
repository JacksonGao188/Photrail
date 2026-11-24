package server

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"trailog/internal/auth"
	"trailog/internal/model"
)

const ctxUserID = "userID"

func (s *Server) authOptional(c *gin.Context) {
	header := c.GetHeader("Authorization")
	if strings.HasPrefix(header, "Bearer ") {
		token := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
		if id, err := auth.ParseToken(s.cfg.JWTSecret, token); err == nil {
			c.Set(ctxUserID, id)
		}
	}
	c.Next()
}

func (s *Server) authRequired(c *gin.Context) {
	header := c.GetHeader("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		fail(c, http.StatusUnauthorized, "unauthorized", "请先登录")
		c.Abort()
		return
	}
	token := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
	id, err := auth.ParseToken(s.cfg.JWTSecret, token)
	if err != nil {
		fail(c, http.StatusUnauthorized, "unauthorized", "登录状态已失效，请重新登录")
		c.Abort()
		return
	}
	c.Set(ctxUserID, id)
	c.Next()
}

func currentUserID(c *gin.Context) string {
	v, ok := c.Get(ctxUserID)
	if !ok {
		return ""
	}
	id, _ := v.(string)
	return id
}

// viewerUUID 返回当前用户 ID；匿名访问时返回零值 UUID，供 SQL 使用。
func viewerUUID(c *gin.Context) string {
	if id := currentUserID(c); id != "" {
		return id
	}
	return uuid.Nil.String()
}

func fail(c *gin.Context, status int, code, message string) {
	c.JSON(status, gin.H{"error": gin.H{"code": code, "message": message}})
}

func ok(c *gin.Context, data any) {
	c.JSON(http.StatusOK, data)
}

func publicUser(u *model.User) *model.User {
	if u == nil {
		return nil
	}
	cp := *u
	cp.Email = ""
	cp.PasswordHash = ""
	return &cp
}

func validWatermark(id string) bool {
	for _, t := range supportedWatermarks {
		if t["id"] == id {
			return true
		}
	}
	return false
}

// validGender 校验性别取值：male（男）/ female（女）/ 空字符串（未设置）。
func validGender(v string) bool {
	return v == "" || v == "male" || v == "female"
}

func containsString(list []string, v string) bool {
	for _, item := range list {
		if item == v {
			return true
		}
	}
	return false
}

func trimAll(list []string) []string {
	out := make([]string, 0, len(list))
	for _, v := range list {
		v = strings.TrimSpace(v)
		if v != "" {
			out = append(out, v)
		}
	}
	return out
}
