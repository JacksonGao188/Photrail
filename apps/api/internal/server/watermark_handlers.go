package server

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"trailog/internal/model"
	"trailog/internal/store"
)

// defaultWatermarkID 是新用户与未知 / 历史脏值的兜底模版。
// 新增模版永远追加在列表后段，这条 id 必须保持稳定，否则旧配置会指向不存在的模版。
const defaultWatermarkID = "classic"

// 水印模版定义，与 packages/shared 的 WATERMARK_TEMPLATES 一一对应：
// 前端按 layout 渲染版式，后端只用 id 做校验，gender 取自用户资料。
// Ink 是模版主文字 / 线条的默认颜色，前端渲染时按它上色（accent 只做强调色）。
type watermarkTemplate struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Layout      string `json:"layout"`
	Accent      string `json:"accent"`
	Ink         string `json:"ink"`
}

// 9 套可选模版 + 关闭选项，每套版式（layout）互不重叠：
// 白边 / 相机参数 / 极简叠字 / 性别徽章 / 明信片邮戳 / 车票票根 / 四角描边 / 斜角丝带 / 取景器 HUD。
// 前 5 条（classic/film/minimal/badge/none）是 REQ-124 的原有模版，id 与参数都不改，已保存的配置照旧可用。
var watermarkTemplates = []watermarkTemplate{
	{ID: "classic", Name: "经典白边", Description: "白色卡纸边框 + 底边说明文字，像一张刚冲印出来的相片", Layout: "matte", Accent: "#F4E9D8", Ink: "#1F1C18"},
	{ID: "film", Name: "相机参数风", Description: "底部黑色信息条，标注相机、镜头、ISO 与快门", Layout: "camera", Accent: "#E8C547", Ink: "#E8C547"},
	{ID: "minimal", Name: "极简文字叠印", Description: "右下角直接叠一行署名，不加任何底衬", Layout: "type", Accent: "#FFFFFF", Ink: "#FFFFFF"},
	{ID: "badge", Name: "性别徽章风", Description: "左上角圆形徽章，把性别（男 / 女）与署名做成个人印记", Layout: "gender-badge", Accent: "#E4572E", Ink: "#FFFFFF"},
	{ID: "postcard", Name: "明信片邮戳", Description: "底部米色纸条配一枚圆形邮戳，把城市与日期写成寄给自己的明信片", Layout: "postcard", Accent: "#C86B4A", Ink: "#3F3128"},
	{ID: "ticket", Name: "车票票根", Description: "底部票据条 + 虚线撕口，像一张随身带走的登机牌票根", Layout: "ticket", Accent: "#2F6F5E", Ink: "#F2EFE6"},
	{ID: "frame", Name: "四角描边", Description: "只画四角 L 形细线与一行小字，画面干净得像取景框", Layout: "corner-frame", Accent: "#F5F1E8", Ink: "#FFFFFF"},
	{ID: "ribbon", Name: "斜角丝带", Description: "右上角斜拉一条丝带，把性别（男 / 女）与署名绣在带上", Layout: "ribbon", Accent: "#7C5CBF", Ink: "#FFFFFF"},
	{ID: "hud", Name: "取景器 HUD", Description: "四角取景刻度 + 等宽字体参数，像相机取景器里的信息层", Layout: "hud", Accent: "#4DE1C1", Ink: "#4DE1C1"},
	{ID: "none", Name: "不添加水印", Description: "保持照片原始构图", Layout: "none", Accent: "#78716C", Ink: "#78716C"},
}

// normalizeWatermark 把库里可能残留的未知 id（历史脏值 / 已下线模版）归一化到默认模版；
// 已知 id（含全部旧 id）原样返回，因此旧配置不会因为新增模版而失效。
func normalizeWatermark(id string) string {
	if validWatermark(id) {
		return id
	}
	return defaultWatermarkID
}

// watermarkConfig 是用户维度的水印配置。gender 只下发机器值（male / female / 空串），
// 中文「男 / 女」由前端 genderLabel() 映射，保证展示口径只有一处。
func watermarkConfig(u *model.User) gin.H {
	return gin.H{
		"template": normalizeWatermark(u.WatermarkTemplate),
		"enabled":  u.WatermarkEnabled,
		"gender":   u.Gender,
	}
}

// listWatermarkTemplates 下发可选模版列表，前端据此渲染选择器，避免前后端各维护一份。
func (s *Server) listWatermarkTemplates(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"templates": watermarkTemplates})
}

// getWatermarkConfig 读取当前登录用户的水印配置（模版 + 开关 + 性别）。
func (s *Server) getWatermarkConfig(c *gin.Context) {
	user, err := s.store.GetUserByID(c.Request.Context(), currentUserID(c))
	if err != nil || user == nil {
		fail(c, http.StatusInternalServerError, "internal", "获取水印配置失败")
		return
	}
	ok(c, gin.H{"config": watermarkConfig(user)})
}

type watermarkConfigRequest struct {
	Template *string `json:"template"`
	Enabled  *bool   `json:"enabled"`
}

// updateWatermarkConfig 保存当前登录用户的水印配置：切换模版与开关都走这里，
// 只更新传入的字段，不碰资料里的其它内容。
func (s *Server) updateWatermarkConfig(c *gin.Context) {
	var req watermarkConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "水印配置格式有误")
		return
	}
	if req.Template == nil && req.Enabled == nil {
		fail(c, http.StatusBadRequest, "bad_request", "请至少提交一项水印配置")
		return
	}
	if req.Template != nil && !validWatermark(*req.Template) {
		fail(c, http.StatusBadRequest, "invalid_watermark", "不支持的水印模版")
		return
	}

	user, err := s.store.UpdateProfile(c.Request.Context(), currentUserID(c), store.ProfileUpdate{
		WatermarkTemplate: req.Template,
		WatermarkEnabled:  req.Enabled,
	})
	if err != nil || user == nil {
		fail(c, http.StatusInternalServerError, "internal", "保存水印配置失败")
		return
	}
	ok(c, gin.H{"config": watermarkConfig(user)})
}
