package server

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// themeOption 是主题色的服务端定义，字段与 packages/shared 的 ThemeOption 一一对应。
// 前端据此渲染主题开关，后端据此校验主题取值，新增主题时两端同步。
type themeOption struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	Name      string `json:"name"`
	ClassName string `json:"className"`
	Color     string `json:"color"`
}

// supportedThemes 顺序即切换顺序：浅色 → 暗夜 → 粉色 → 蓝色 → 黄色 → 浅色。
var supportedThemes = []themeOption{
	{ID: "light", Label: "浅色", Name: "浅色模式", ClassName: "theme-light", Color: "#fafafa"},
	{ID: "dark", Label: "暗夜", Name: "暗夜模式", ClassName: "dark", Color: "#000000"},
	{ID: "pink", Label: "粉色", Name: "粉色模式", ClassName: "theme-pink", Color: "#fdf2f6"},
	{ID: "blue", Label: "蓝色", Name: "蓝色模式", ClassName: "theme-blue", Color: "#f2f7fd"},
	{ID: "yellow", Label: "黄色", Name: "黄色模式", ClassName: "theme-yellow", Color: "#fdf8e8"},
}

// validTheme 校验主题 ID，供后续需要持久化主题偏好的接口复用。
func validTheme(id string) bool {
	for _, t := range supportedThemes {
		if t.ID == id {
			return true
		}
	}
	return false
}

// listThemes 返回全部主题色定义，前端启动时据此同步主题列表。
func (s *Server) listThemes(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"themes": supportedThemes})
}
