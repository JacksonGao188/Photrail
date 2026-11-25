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

// 9 套可选模版 + 关闭选项，全部按徕卡 / 哈苏的影像语言重做：极简留白、小字号细字重、
// 大字符间距、单行短文案，取消粗白边与色块徽章，文字默认落在右下 / 左下角并留安全边距。
// 版式（layout）互不重叠：腰线 / 双行参数 / 极简单行 / 竖排侧签 / 电影字幕 / 参数三联
// / 细线画框 / 机身铭牌 / 机顶刻字。
// id 全部沿用旧值（classic/film/minimal/badge/none 与 postcard/ticket/frame/ribbon/hud），
// 已保存的配置照旧可用，只是渲染出来的视觉换成了新设计。
var watermarkTemplates = []watermarkTemplate{
	{ID: "classic", Name: "徕卡腰线", Description: "单行细字夹在上下两条发丝线之间，像徕卡机背的刻字", Layout: "waistline", Accent: "#F5F2EC", Ink: "#FFFFFF"},
	{ID: "film", Name: "哈苏双行", Description: "上下两行右对齐：相机与光圈 · 快门 · ISO 在上，署名在下", Layout: "stacked", Accent: "#E4DFD4", Ink: "#F7F5F1"},
	{ID: "minimal", Name: "极简单行", Description: "左下角一行署名，无框无底衬，留白最大", Layout: "single", Accent: "#FFFFFF", Ink: "#FFFFFF"},
	{ID: "badge", Name: "竖排侧签", Description: "左侧竖排的一行细字落款，像书脊上的签名", Layout: "vertical", Accent: "#D9D2C4", Ink: "#FFFFFF"},
	{ID: "postcard", Name: "电影黑白", Description: "底部居中的宽字距单行字幕，压一层极淡暗色渐变", Layout: "cinema", Accent: "#CFCAC0", Ink: "#FFFFFF"},
	{ID: "ticket", Name: "参数三联", Description: "品牌 / 参数 / 署名三段，用发丝竖线分隔成一行", Layout: "triplet", Accent: "#C6C0B3", Ink: "#FFFFFF"},
	{ID: "frame", Name: "细线画框", Description: "内缩一根发丝细线框，右下角只留一行小字", Layout: "hairline", Accent: "#FFFFFF", Ink: "#FFFFFF"},
	{ID: "ribbon", Name: "机身铭牌", Description: "左上角两行铭牌小字：品牌在上，署名与性别在下", Layout: "plate", Accent: "#EDE7DB", Ink: "#FFFFFF"},
	{ID: "hud", Name: "机顶刻字", Description: "顶部居中的等宽刻字与一条细线，像相机机顶的铭文", Layout: "engraved", Accent: "#B8B0A0", Ink: "#FFFFFF"},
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
