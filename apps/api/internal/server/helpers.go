package server

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"photrail/internal/auth"
	"photrail/internal/model"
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
	for _, t := range watermarkTemplates {
		if t.ID == id {
			return true
		}
	}
	return false
}

// validGender 校验性别取值：male（男）/ female（女）/ 空字符串（未设置）。
func validGender(v string) bool {
	return v == "" || v == "male" || v == "female"
}

// cameraBrands 是相机品牌水印的取值白名单，与 packages/shared 的 CAMERA_BRAND_OPTIONS
// 和 migration 017/019 的 CHECK 约束一一对应；空字符串表示「无品牌」（默认值）。
// 严格匹配（不忽略大小写、不 TrimSpace），非法值一律拒绝，避免脏值进库。
var cameraBrands = []string{"", "canon", "nikon", "sony", "fujifilm", "leica", "dji", "apple"}

// validCameraBrand 校验相机品牌取值是否属于白名单（含「无品牌」空串）。
func validCameraBrand(v string) bool {
	return containsString(cameraBrands, v)
}

// cameraBrandMarks 是品牌位显示样式的取值白名单，与 packages/shared 的
// CAMERA_BRAND_MARK_OPTIONS 和 migration 018 的 CHECK 约束一一对应：
// logo（只画品牌 logo 图标）/ logo-text（图标 + 品牌名）/ text（纯文字）。
// 空字符串不在白名单里：缺省样式由 normalizeCameraBrandMark 统一归一化到 logo。
var cameraBrandMarks = []string{"logo", "logo-text", "text"}

// defaultCameraBrandMark 是品牌位的默认样式：logo 图标比文字更克制，也最像相机原厂水印。
const defaultCameraBrandMark = "logo"

// validCameraBrandMark 校验品牌位样式是否属于白名单（不含空字符串）。
func validCameraBrandMark(v string) bool {
	return containsString(cameraBrandMarks, v)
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
