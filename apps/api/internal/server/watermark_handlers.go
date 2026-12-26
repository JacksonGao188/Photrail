package server

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"photrail/internal/media"
	"photrail/internal/model"
	"photrail/internal/store"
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

// cameraBrandLogoOption 是内置品牌 logo 下发项：key 是品牌机器值（与 EXIF 识别、
// exif.cameraBrand 同一口径），svg 是 12x12 viewBox 的自绘简标（fill="currentColor"
// 风格的 path 片段）。前端拿到后包进 <svg fill="currentColor">，按水印文字色与
// 透明度渲染，实现「大小与透明度协调、不遮挡关键信息」；未内置的品牌不下发，
// 前端不叠加 logo。
type cameraBrandLogoOption struct {
	Brand string `json:"brand"`
	SVG   string `json:"svg"`
}

// 设计模版（徕卡系 + 哈苏系两组各自延展）+ 「不添加水印」开关项，全部按两家的官方水印语言：
// 徕卡系是细体无衬线 / 衬线混排、极紧字距、左下或右下留白区、机型 + 参数两行、可选克制红点；
// 哈苏系是居中或右下极简、细分隔线、大写宽字距、参数用斜杠分隔、整体低对比（白 80% / 黑 60%）。
// 全部取消厚重阴影、描边与色块徽章；版式（layout）互不重叠，且与系别一一对应。
// id 只增不删：classic/film/minimal/badge/none 与 postcard/ticket/frame/ribbon/hud 沿用旧值，
// square 与后来追加的 silhouette/diagonal/mono/footer/mark/axis/column/plinth/caption/ledger
// 都是新增 id，已保存的配置照旧可用。
var watermarkTemplates = []watermarkTemplate{
	// ── 徕卡系 ──
	{ID: "classic", Name: "徕卡 · 银盐落款", Description: "左下角三行落款：机型、光圈 / 快门 / ISO、版权，机型前一枚克制红点", Family: "leica", Layout: "leica-signature", Ink: "#FAF8F4", InkOnLight: "#1B1917", Accent: "#D0201D"},
	{ID: "film", Name: "徕卡 · 机背刻线", Description: "右下角：衬线机型压在一条发丝刻线上，等宽参数与版权紧随其下", Family: "leica", Layout: "leica-rule", Ink: "#F1E8D8", InkOnLight: "#2A231B", Accent: "#C9A87C"},
	{ID: "minimal", Name: "徕卡 · 素白双行", Description: "左下角两行白字，无红点无线条，机型字号最大、字距压到最紧", Family: "leica", Layout: "leica-plain", Ink: "#FFFFFF", InkOnLight: "#101010", Accent: "#9C9A94"},
	{ID: "badge", Name: "徕卡 · 竖排侧签", Description: "左侧竖排三列：机型 / 参数 / 版权并排，底部一枚小红点", Family: "leica", Layout: "leica-side", Ink: "#F6F1E7", InkOnLight: "#232019", Accent: "#C0332B"},
	{ID: "postcard", Name: "徕卡 · 双线夹签", Description: "左下角：机型与参数左右分列，被上下两条发丝线夹住", Family: "leica", Layout: "leica-bracket", Ink: "#FBF6EB", InkOnLight: "#33291E", Accent: "#B4A88F"},
	{ID: "silhouette", Name: "徕卡 · 发丝画框", Description: "四边内嵌一条发丝细框，机型与参数落在框内左下角，画面自带取景感", Family: "leica", Layout: "leica-frame", Ink: "#F5F2EC", InkOnLight: "#1F1D1A", Accent: "#E0DCD2"},
	{ID: "diagonal", Name: "徕卡 · 对角双签", Description: "机型与一枚红点在左上角，参数与版权在右下角，沿对角线呼应", Family: "leica", Layout: "leica-diagonal", Ink: "#F8F4EA", InkOnLight: "#1D1A16", Accent: "#D62B22"},
	{ID: "mono", Name: "徕卡 · 等宽铭牌", Description: "左下角两行等宽字：机型大写，参数收在方括号里，版权行首一道短横线", Family: "leica", Layout: "leica-mono", Ink: "#EFEDE8", InkOnLight: "#191817", Accent: "#8E8B85"},
	{ID: "footer", Name: "徕卡 · 底栏双分", Description: "底部通栏一条发丝线：线上机型左对齐、参数右对齐，版权在线下右侧", Family: "leica", Layout: "leica-footer", Ink: "#F3EFE6", InkOnLight: "#221F1A", Accent: "#C8BFA8"},
	{ID: "mark", Name: "徕卡 · 右上角标", Description: "右上角两行：机型与参数右对齐，一根发丝竖线在右侧收边，版权省略", Family: "leica", Layout: "leica-mark", Ink: "#FBF8F2", InkOnLight: "#171513", Accent: "#D4423A"},
	// ── 哈苏系 ──
	{ID: "ticket", Name: "哈苏 · 中轴铭文", Description: "底部居中：大写机型、一条细分隔线、斜杠分隔的参数与版权", Family: "hasselblad", Layout: "hasselblad-center", Ink: "#E8E6E1", InkOnLight: "#1A1A1A", Accent: "#C7C1B4"},
	{ID: "frame", Name: "哈苏 · 右下极简", Description: "右下角右对齐三行：机型在上，斜杠参数与版权在下，不加分隔线", Family: "hasselblad", Layout: "hasselblad-corner", Ink: "#EDEBE6", InkOnLight: "#212121", Accent: "#D9D5CC"},
	{ID: "ribbon", Name: "哈苏 · 竖线铭条", Description: "左下角：文字左侧一条竖向细分隔线，机型 / 参数 / 版权三行依次收窄", Family: "hasselblad", Layout: "hasselblad-rail", Ink: "#E4E1DA", InkOnLight: "#272727", Accent: "#B6AF9F"},
	{ID: "hud", Name: "哈苏 · 单行斜杠", Description: "底部居中单行：机型与参数全部用斜杠串起，版权收窄一号", Family: "hasselblad", Layout: "hasselblad-inline", Ink: "#EAE8E3", InkOnLight: "#1E1E1E", Accent: "#CFC8BA"},
	{ID: "square", Name: "哈苏 · 分栏铭牌", Description: "右下角：机型与参数用一条竖向细线分成两栏，版权在下方", Family: "hasselblad", Layout: "hasselblad-pair", Ink: "#E7E4DE", InkOnLight: "#242424", Accent: "#A8A192"},
	{ID: "axis", Name: "哈苏 · 线上双行", Description: "底部居中：机型、斜杠参数、一条横贯细线、版权，细线落在参数之后", Family: "hasselblad", Layout: "hasselblad-duo", Ink: "#ECEAE4", InkOnLight: "#1C1C1C", Accent: "#C2BCAE"},
	{ID: "column", Name: "哈苏 · 索引条目", Description: "右下角右对齐：机型 / 参数 / 版权逐行列出，每行行首一枚小中点", Family: "hasselblad", Layout: "hasselblad-index", Ink: "#E3E0D9", InkOnLight: "#292929", Accent: "#ADA79A"},
	{ID: "plinth", Name: "哈苏 · 细框铭牌", Description: "右下角一圈发丝细框：框内机型与斜杠参数上下两行，宽字距低对比", Family: "hasselblad", Layout: "hasselblad-box", Ink: "#E6E3DC", InkOnLight: "#1B1B1B", Accent: "#BCB5A6"},
	{ID: "caption", Name: "哈苏 · 居中图注", Description: "底部居中两行：机型在上，参数与版权用斜杠连成一行、字号收小，不加分隔线", Family: "hasselblad", Layout: "hasselblad-caption", Ink: "#EEECE7", InkOnLight: "#232323", Accent: "#D2CCBF"},
	{ID: "ledger", Name: "哈苏 · 左上名录", Description: "左上角左对齐：机型在上，参数与版权逐行以一道短横线起头，逐行缩窄", Family: "hasselblad", Layout: "hasselblad-ledger", Ink: "#E1DED7", InkOnLight: "#262626", Accent: "#A49D8E"},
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

// cameraBrandOptions 是相机品牌的可选项（机器值 + 展示名），与 packages/shared 的
// CAMERA_BRAND_OPTIONS 一一对应；空字符串项的展示名为「无品牌」，是默认值。
// 品牌 logo 由前端用自绘 SVG 简标绘制，这里不提供也不引用任何商标图片资源。
type cameraBrandOption struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

var cameraBrandOptions = []cameraBrandOption{
	{ID: "", Label: "无品牌"},
	{ID: "canon", Label: "Canon"},
	{ID: "nikon", Label: "Nikon"},
	{ID: "sony", Label: "Sony"},
	{ID: "fujifilm", Label: "Fujifilm"},
	{ID: "leica", Label: "Leica"},
	{ID: "dji", Label: "DJI"},
	{ID: "apple", Label: "Apple"},
}

// cameraBrandMarkOptions 是品牌位显示样式的可选项，与 packages/shared 的
// CAMERA_BRAND_MARK_OPTIONS 一一对应：logo 只画品牌 logo 图标，logo-text 是图标 + 品牌名，
// text 是纯文字。设置页据此渲染三档切换，避免前后端各维护一份名单。
type cameraBrandMarkOption struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Description string `json:"description"`
}

var cameraBrandMarkOptions = []cameraBrandMarkOption{
	{ID: "logo", Label: "仅 logo", Description: "只画品牌 logo 图标，与品牌名区分、最克制"},
	{ID: "logo-text", Label: "logo + 文字", Description: "品牌 logo 图标在前，品牌名文字在后"},
	{ID: "text", Label: "仅文字", Description: "只写品牌名文字，不加任何图标"},
}

// normalizeCameraBrandMark 把空串 / 未知值归一化到默认样式（logo），
// 保证读取路径永远下发白名单内的值，老用户没存过这个字段也能正常工作。
func normalizeCameraBrandMark(mark string) string {
	if validCameraBrandMark(mark) {
		return mark
	}
	return defaultCameraBrandMark
}

// normalizeCameraBrand 把库里可能残留的非法品牌值归一化到「无品牌」，
// 保证读取路径永远下发白名单内的值，老用户不会被新字段影响。
func normalizeCameraBrand(brand string) string {
	if validCameraBrand(brand) {
		return brand
	}
	return ""
}

// watermarkConfig 是用户维度的水印配置。gender 只下发机器值（male / female / 空串），
// 中文「男 / 女」由前端 genderLabel() 映射，保证展示口径只有一处。
// cameraBrand 同理只下发机器值（canon / nikon / ... / 空串 = 无牌），
// 空串时前端渲染层不叠加任何品牌角标，输出与新增该能力之前完全一致。
// cameraBrandMark 下发品牌位的显示样式（logo / logo-text / text）：
// logo 只画图标，logo-text 是图标 + 文字，text 是纯文字。
func watermarkConfig(u *model.User) gin.H {
	return gin.H{
		"template":        normalizeWatermark(u.WatermarkTemplate),
		"enabled":         u.WatermarkEnabled,
		"gender":          u.Gender,
		"cameraBrand":     normalizeCameraBrand(u.CameraBrand),
		"cameraBrandMark": normalizeCameraBrandMark(u.CameraBrandMark),
	}
}

// listWatermarkTemplates 下发可选模版列表、相机品牌选项与品牌位样式选项，
// 前端据此渲染选择器，避免前后端各维护一份名单。新增字段都是追加的，
// 模版列表（templates）结构保持不变。
func (s *Server) listWatermarkTemplates(c *gin.Context) {
	logos := make([]cameraBrandLogoOption, 0, len(media.CameraBrandKeys()))
	for _, key := range media.CameraBrandKeys() {
		if svg := media.CameraBrandLogo(key); svg != "" {
			logos = append(logos, cameraBrandLogoOption{Brand: key, SVG: svg})
		}
	}
	// cameraBrandLogos 是追加字段：老客户端不读它，接口契约保持兼容。
	c.JSON(http.StatusOK, gin.H{
		"templates":        watermarkTemplates,
		"cameraBrands":     cameraBrandOptions,
		"cameraBrandMarks": cameraBrandMarkOptions,
		"cameraBrandLogos": logos,
	})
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
	// CameraBrand 为空字符串表示「无品牌」；nil 表示本次不改（保持旧客户端兼容）。
	CameraBrand *string `json:"cameraBrand"`
	// CameraBrandMark 是品牌位显示样式（logo / logo-text / text）；nil 表示本次不改，
	// 旧客户端不传这个字段时的行为与之前完全一致。
	CameraBrandMark *string `json:"cameraBrandMark"`
}

// updateWatermarkConfig 保存当前登录用户的水印配置：切换模版、开关与相机品牌都走这里，
// 只更新传入的字段，不碰资料里的其它内容。
func (s *Server) updateWatermarkConfig(c *gin.Context) {
	var req watermarkConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "bad_request", "水印配置格式有误")
		return
	}
	if req.Template == nil && req.Enabled == nil && req.CameraBrand == nil && req.CameraBrandMark == nil {
		fail(c, http.StatusBadRequest, "bad_request", "请至少提交一项水印配置")
		return
	}
	if req.Template != nil && !validWatermark(*req.Template) {
		fail(c, http.StatusBadRequest, "invalid_watermark", "不支持的水印模版")
		return
	}
	// 相机品牌做枚举白名单校验：'Canon'、'leica ' 这类大小写 / 空格偏差也直接拒绝，
	// 错误码与提示都明确到字段，前端可以把原因直接展示给用户。
	if req.CameraBrand != nil && !validCameraBrand(*req.CameraBrand) {
		fail(c, http.StatusBadRequest, "invalid_camera_brand", "不支持的相机品牌")
		return
	}
	// 品牌位样式同样走枚举白名单：只接受 logo / logo-text / text，空串与未知值都拒绝，
	// 避免脏值进库（没选样式就不传这个字段，而不是传空串）。
	if req.CameraBrandMark != nil && !validCameraBrandMark(*req.CameraBrandMark) {
		fail(c, http.StatusBadRequest, "invalid_camera_brand_mark", "不支持的品牌标识样式")
		return
	}

	user, err := s.store.UpdateProfile(c.Request.Context(), currentUserID(c), store.ProfileUpdate{
		WatermarkTemplate: req.Template,
		WatermarkEnabled:  req.Enabled,
		CameraBrand:       req.CameraBrand,
		CameraBrandMark:   req.CameraBrandMark,
	})
	if err != nil || user == nil {
		fail(c, http.StatusInternalServerError, "internal", "保存水印配置失败")
		return
	}
	ok(c, gin.H{"config": watermarkConfig(user)})
}
