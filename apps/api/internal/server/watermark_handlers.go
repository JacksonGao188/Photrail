package server

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"trailog/internal/model"
	"trailog/internal/store"
)

// 水印模版定义，与 packages/shared 的 WATERMARK_TEMPLATES 一一对应：
// 前端按 layout 渲染版式，后端只用 id 做校验，gender 取自用户资料。
type watermarkTemplate struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Layout      string `json:"layout"`
	Accent      string `json:"accent"`
}

// 4 套可选模版 + 关闭选项，风格互不重叠：白边 / 相机参数 / 极简叠字 / 性别徽章。
var watermarkTemplates = []watermarkTemplate{
	{ID: "classic", Name: "经典白边", Description: "白色卡纸边框 + 底边说明文字，像一张刚冲印出来的相片", Layout: "matte", Accent: "#F4E9D8"},
	{ID: "film", Name: "相机参数风", Description: "底部黑色信息条，标注相机、镜头、ISO 与快门", Layout: "camera", Accent: "#E8C547"},
	{ID: "minimal", Name: "极简文字叠印", Description: "右下角直接叠一行署名，不加任何底衬", Layout: "type", Accent: "#FFFFFF"},
	{ID: "badge", Name: "性别徽章风", Description: "左上角圆形徽章，把性别（男 / 女）与署名做成个人印记", Layout: "gender-badge", Accent: "#E4572E"},
	{ID: "none", Name: "不添加水印", Description: "保持照片原始构图", Layout: "none", Accent: "#78716C"},
}

// watermarkConfig 是用户维度的水印配置。gender 只下发机器值（male / female / 空串），
// 中文「男 / 女」由前端 genderLabel() 映射，保证展示口径只有一处。
func watermarkConfig(u *model.User) gin.H {
	return gin.H{
		"template": u.WatermarkTemplate,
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
