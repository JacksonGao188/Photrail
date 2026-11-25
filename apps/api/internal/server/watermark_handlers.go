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
// Family 是设计系别（leica / hasselblad / none），设置页据此把模版分成徕卡系与哈苏系两组；
// Ink / InkOnLight 是深色底与浅色底上的主文字色，前端渲染时按它上色（Accent 只做红点 / 刻线）。
type watermarkTemplate struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Family      string `json:"family"`
	Layout      string `json:"layout"`
	Ink         string `json:"ink"`
	InkOnLight  string `json:"inkOnLight"`
	Accent      string `json:"accent"`
}

// 10 套设计模版（徕卡系 5 套 + 哈苏系 5 套）+ 「不添加水印」开关项，全部按两家的官方水印语言重做：
// 徕卡系是细体无衬线 / 衬线混排、极紧字距、左下或右下留白区、机型 + 参数两行、可选克制红点；
// 哈苏系是居中或右下极简、细分隔线、大写宽字距、参数用斜杠分隔、整体低对比（白 80% / 黑 60%）。
// 全部取消厚重阴影、描边与色块徽章；版式（layout）互不重叠，且与系别一一对应。
// id 只增不删：classic/film/minimal/badge/none 与 postcard/ticket/frame/ribbon/hud 沿用旧值，
// square 是本次为凑满哈苏系 5 套新增的 id，已保存的配置照旧可用。
var watermarkTemplates = []watermarkTemplate{
	// ── 徕卡系 5 套 ──
	{ID: "classic", Name: "徕卡 · 银盐落款", Description: "左下角三行落款：机型、光圈 / 快门 / ISO、版权，机型前一枚克制红点", Family: "leica", Layout: "leica-signature", Ink: "#FAF8F4", InkOnLight: "#1B1917", Accent: "#D0201D"},
	{ID: "film", Name: "徕卡 · 机背刻线", Description: "右下角：衬线机型压在一条发丝刻线上，等宽参数与版权紧随其下", Family: "leica", Layout: "leica-rule", Ink: "#F1E8D8", InkOnLight: "#2A231B", Accent: "#C9A87C"},
	{ID: "minimal", Name: "徕卡 · 素白双行", Description: "左下角两行白字，无红点无线条，机型字号最大、字距压到最紧", Family: "leica", Layout: "leica-plain", Ink: "#FFFFFF", InkOnLight: "#101010", Accent: "#9C9A94"},
	{ID: "badge", Name: "徕卡 · 竖排侧签", Description: "左侧竖排三列：机型 / 参数 / 版权并排，底部一枚小红点", Family: "leica", Layout: "leica-side", Ink: "#F6F1E7", InkOnLight: "#232019", Accent: "#C0332B"},
	{ID: "postcard", Name: "徕卡 · 双线夹签", Description: "左下角：机型与参数左右分列，被上下两条发丝线夹住", Family: "leica", Layout: "leica-bracket", Ink: "#FBF6EB", InkOnLight: "#33291E", Accent: "#B4A88F"},
	// ── 哈苏系 5 套 ──
	{ID: "ticket", Name: "哈苏 · 中轴铭文", Description: "底部居中：大写机型、一条细分隔线、斜杠分隔的参数与版权", Family: "hasselblad", Layout: "hasselblad-center", Ink: "#E8E6E1", InkOnLight: "#1A1A1A", Accent: "#C7C1B4"},
	{ID: "frame", Name: "哈苏 · 右下极简", Description: "右下角右对齐三行：机型在上，斜杠参数与版权在下，不加分隔线", Family: "hasselblad", Layout: "hasselblad-corner", Ink: "#EDEBE6", InkOnLight: "#212121", Accent: "#D9D5CC"},
	{ID: "ribbon", Name: "哈苏 · 竖线铭条", Description: "左下角：文字左侧一条竖向细分隔线，机型 / 参数 / 版权三行依次收窄", Family: "hasselblad", Layout: "hasselblad-rail", Ink: "#E4E1DA", InkOnLight: "#272727", Accent: "#B6AF9F"},
	{ID: "hud", Name: "哈苏 · 单行斜杠", Description: "底部居中单行：机型与参数全部用斜杠串起，版权收窄一号", Family: "hasselblad", Layout: "hasselblad-inline", Ink: "#EAE8E3", InkOnLight: "#1E1E1E", Accent: "#CFC8BA"},
	{ID: "square", Name: "哈苏 · 分栏铭牌", Description: "右下角：机型与参数用一条竖向细线分成两栏，版权在下方", Family: "hasselblad", Layout: "hasselblad-pair", Ink: "#E7E4DE", InkOnLight: "#242424", Accent: "#A8A192"},
	{ID: "none", Name: "不添加水印", Description: "保持照片原始构图", Family: "none", Layout: "none", Ink: "#78716C", InkOnLight: "#78716C", Accent: "#78716C"},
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
