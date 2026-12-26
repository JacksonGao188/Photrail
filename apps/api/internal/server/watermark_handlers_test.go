package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"photrail/internal/media"
	"photrail/internal/model"
)

// 设计模版总数与各系别套数（不含「不添加水印」）：新增模版时只改这三个常量，
// 下面的用例都按它们推导期望值，避免逐个改写硬编码数字。
const (
	wantDesignTemplates     = 20
	wantLeicaTemplates      = 10
	wantHasselbladTemplates = 10
)

// 模版列表接口下发「不添加水印」+ 全部设计模版，每套设计模版的版式（layout）互不相同，
// 前端才能渲染出风格差异明显的预览。
func TestListWatermarkTemplatesAreComplete(t *testing.T) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	s := &Server{}
	s.listWatermarkTemplates(c)

	if w.Code != http.StatusOK {
		t.Fatalf("状态码 = %d, want 200", w.Code)
	}
	var resp struct {
		Templates []struct {
			ID          string `json:"id"`
			Name        string `json:"name"`
			Description string `json:"description"`
			Family      string `json:"family"`
			Layout      string `json:"layout"`
			Accent      string `json:"accent"`
			Ink         string `json:"ink"`
			InkOnLight  string `json:"inkOnLight"`
		} `json:"templates"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("响应不是合法 JSON：%v（body=%s）", err, w.Body.String())
	}
	if len(resp.Templates) != wantDesignTemplates+1 {
		t.Fatalf("模版数 = %d, want %d（设计模版 + 不添加水印）", len(resp.Templates), wantDesignTemplates+1)
	}

	selectable := 0
	layouts := map[string]bool{}
	ids := map[string]bool{}
	for _, tpl := range resp.Templates {
		if tpl.ID == "" || tpl.Name == "" || tpl.Description == "" || tpl.Layout == "" || tpl.Accent == "" || tpl.Ink == "" || tpl.Family == "" || tpl.InkOnLight == "" {
			t.Fatalf("模版字段不完整：%+v", tpl)
		}
		if ids[tpl.ID] {
			t.Fatalf("模版 id 重复：%s", tpl.ID)
		}
		ids[tpl.ID] = true
		if !validWatermark(tpl.ID) {
			t.Fatalf("模版 %s 未通过 validWatermark 校验，用户无法保存该模版", tpl.ID)
		}
		if tpl.ID == "none" {
			continue
		}
		selectable++
		if layouts[tpl.Layout] {
			t.Fatalf("版式 %s 重复，模版之间应风格可辨", tpl.Layout)
		}
		layouts[tpl.Layout] = true
	}
	if selectable != wantDesignTemplates {
		t.Fatalf("可选水印模版 = %d 套, want %d", selectable, wantDesignTemplates)
	}
}

// 原有 5 个模版 id 必须仍然有效（不破坏已保存配置），新增模版 id 也要在名单里。
func TestWatermarkTemplateIDsStayCompatible(t *testing.T) {
	if len(watermarkTemplates) != wantDesignTemplates+1 {
		t.Fatalf("模版数量 = %d, want %d（设计模版 + 不添加水印）", len(watermarkTemplates), wantDesignTemplates+1)
	}
	legacy := []string{"classic", "film", "minimal", "badge", "none"}
	added := []string{"postcard", "ticket", "frame", "ribbon", "hud", "square", "silhouette", "diagonal", "mono", "footer", "mark", "axis", "column", "plinth", "caption", "ledger"}
	for _, id := range append(append([]string{}, legacy...), added...) {
		if !validWatermark(id) {
			t.Fatalf("模版 id %q 未通过 validWatermark，已保存的配置会失效", id)
		}
		if got := normalizeWatermark(id); got != id {
			t.Fatalf("normalizeWatermark(%q) = %q, 已知 id 不能改写成其它值", id, got)
		}
	}
}

// 10 套模版必须明确分成徕卡系与哈苏系两组（+ 不添加水印），
// 且每套都有独立配色（ink / inkOnLight 成对，深色底与浅色底都可用）。
func TestWatermarkTemplatesGroupedByFamily(t *testing.T) {
	counts := map[string]int{}
	inks := map[string]bool{}
	for _, tpl := range watermarkTemplates {
		switch tpl.Family {
		case "leica", "hasselblad":
			counts[tpl.Family]++
		case "none":
			if tpl.ID != "none" {
				t.Fatalf("模版 %s 的 family = none，只有关闭项才能这样标", tpl.ID)
			}
			continue
		default:
			t.Fatalf("模版 %s 的 family = %q，只能是 leica / hasselblad / none", tpl.ID, tpl.Family)
		}
		if !strings.HasPrefix(tpl.Layout, tpl.Family+"-") {
			t.Fatalf("模版 %s 的版式 %q 与系别 %q 不匹配", tpl.ID, tpl.Layout, tpl.Family)
		}
		if tpl.Ink == tpl.InkOnLight {
			t.Fatalf("模版 %s 的深底 / 浅底字色相同（%s），浅色照片上会看不见", tpl.ID, tpl.Ink)
		}
		if inks[tpl.Ink] {
			t.Fatalf("模版 %s 与他人共用主字色 %s，每套应有独立配色", tpl.ID, tpl.Ink)
		}
		inks[tpl.Ink] = true
	}
	if counts["leica"] != wantLeicaTemplates {
		t.Fatalf("徕卡系模版 = %d 套, want %d", counts["leica"], wantLeicaTemplates)
	}
	if counts["hasselblad"] != wantHasselbladTemplates {
		t.Fatalf("哈苏系模版 = %d 套, want %d", counts["hasselblad"], wantHasselbladTemplates)
	}
}

// 旧版装饰性版式（粗白边 / 色块徽章 / 斜角丝带 / 邮戳 / 票根 / 取景刻度）必须彻底下线：
// 全部模版都是徕卡 / 哈苏风格后，下发列表里不能再出现这些 layout。
func TestWatermarkLayoutsAreRedesigned(t *testing.T) {
	legacy := map[string]bool{
		"matte": true, "camera": true, "type": true, "gender-badge": true,
		"postcard": true, "ticket": true, "corner-frame": true, "ribbon": true, "hud": true,
		"waistline": true, "stacked": true, "single": true, "vertical": true,
		"cinema": true, "triplet": true, "hairline": true, "plate": true, "engraved": true,
	}
	for _, tpl := range watermarkTemplates {
		if legacy[tpl.Layout] {
			t.Fatalf("模版 %s 仍在用旧版式 %s，重做后不应残留粗边框 / 色块徽章等旧设计", tpl.ID, tpl.Layout)
		}
	}
	// 风格间要能一眼区分：除 none 外每套模版的 layout 不重复。
	seen := map[string]string{}
	for _, tpl := range watermarkTemplates {
		if tpl.Layout == "none" {
			continue
		}
		if prev, ok := seen[tpl.Layout]; ok {
			t.Fatalf("模版 %s 与 %s 共用版式 %s，风格区分度不够", tpl.ID, prev, tpl.Layout)
		}
		seen[tpl.Layout] = tpl.ID
	}
}

// 未知 / 已下线的模版 id 读取时归一化到默认模版，而不是把脏值原样下发给前端。
func TestWatermarkConfigFallsBackForUnknownTemplate(t *testing.T) {
	for _, id := range []string{"hologram", "MAYBE", "", "classic "} {
		u := &model.User{ID: "u1", Username: "tester", Gender: "male", WatermarkTemplate: id, WatermarkEnabled: true}
		cfg := watermarkConfig(u)
		if cfg["template"] != "classic" {
			t.Fatalf("模板 id %q: 已知配置回退值 = %v, want classic", id, cfg["template"])
		}
		if cfg["gender"] != "male" {
			t.Fatalf("模板 id %q: 回退不应影响 gender，got %v", id, cfg["gender"])
		}
	}
}

// 未知模版必须在写库前被拒绝，返回 400 invalid_watermark。
func TestUpdateWatermarkConfigRejectsUnknownTemplate(t *testing.T) {
	s := &Server{}
	body := `{"template":"hologram"}`
	c, w := genderRequest(t, http.MethodPut, "/api/watermarks/config", body)
	s.updateWatermarkConfig(c)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("状态码 = %d, want 400（body=%s）", w.Code, w.Body.String())
	}
	if code := errorCode(t, w); code != "invalid_watermark" {
		t.Fatalf("错误码 = %q, want invalid_watermark", code)
	}
}

// 空请求体什么都不会改，应明确报错而不是当成成功。
func TestUpdateWatermarkConfigRequiresFields(t *testing.T) {
	s := &Server{}
	c, w := genderRequest(t, http.MethodPut, "/api/watermarks/config", `{}`)
	s.updateWatermarkConfig(c)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("状态码 = %d, want 400（body=%s）", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), "bad_request") {
		t.Fatalf("错误码应为 bad_request（body=%s）", w.Body.String())
	}
}

// 水印配置响应带着用户 gender 的机器值，前端 genderLabel 才能渲染 男 / 女。
func TestWatermarkConfigCarriesGender(t *testing.T) {
	for _, gender := range []string{"male", "female", ""} {
		u := &model.User{ID: "u1", Username: "tester", Gender: gender, WatermarkTemplate: "classic", WatermarkEnabled: true}
		cfg := watermarkConfig(u)
		if cfg["gender"] != gender {
			t.Fatalf("gender=%q: 配置里的 gender = %v, want %q", gender, cfg["gender"], gender)
		}
		if cfg["template"] == nil || cfg["enabled"] == nil {
			t.Fatalf("gender=%q: 配置缺少 template / enabled: %+v", gender, cfg)
		}
	}
}

// 相机品牌白名单：空串（无品牌）与 6 个品牌合法，其余（含大小写 / 空格偏差与已下线值）一律非法。
func TestValidCameraBrandWhitelist(t *testing.T) {
	for _, brand := range []string{"", "canon", "nikon", "sony", "fujifilm", "leica", "dji"} {
		if !validCameraBrand(brand) {
			t.Fatalf("validCameraBrand(%q) = false, want true", brand)
		}
	}
	for _, brand := range []string{"Canon", "CANON", "canon ", " canon", "olympus", "panasonic", "hasselblad", "unknown"} {
		if validCameraBrand(brand) {
			t.Fatalf("validCameraBrand(%q) = true, want false（不在枚举白名单内）", brand)
		}
	}
	if len(cameraBrands) != len(cameraBrandOptions) {
		t.Fatalf("品牌白名单 %d 项与下发选项 %d 项不一致", len(cameraBrands), len(cameraBrandOptions))
	}
	if cameraBrandOptions[0].ID != "" || cameraBrandOptions[0].Label != "无品牌" {
		t.Fatalf("首个品牌选项应为「无品牌」空串，got %+v", cameraBrandOptions[0])
	}
}

// 「无品牌」是默认值：配置接口必须下发空串，且不影响模版 / 开关 / 性别的输出。
func TestWatermarkConfigDefaultsToNoBrand(t *testing.T) {
	u := &model.User{ID: "u1", Username: "tester", Gender: "male", WatermarkTemplate: "classic", WatermarkEnabled: true}
	cfg := watermarkConfig(u)
	if cfg["cameraBrand"] != "" {
		t.Fatalf("未选品牌时 cameraBrand = %v, want 空串（无品牌）", cfg["cameraBrand"])
	}
	if cfg["template"] != "classic" || cfg["enabled"] != true || cfg["gender"] != "male" {
		t.Fatalf("新增字段不应影响既有配置输出：%+v", cfg)
	}
}

// 品牌值原样下发（前端 cameraBrandLabel 据此渲染），库里的脏值归一化到「无品牌」。
func TestWatermarkConfigCarriesCameraBrand(t *testing.T) {
	cases := map[string]string{
		"canon":    "canon",
		"nikon":    "nikon",
		"sony":     "sony",
		"fujifilm": "fujifilm",
		"leica":    "leica",
		"dji":      "dji",
		"":         "",
		"Canon":    "",
		"phone":    "",
	}
	for stored, want := range cases {
		u := &model.User{ID: "u1", Username: "tester", WatermarkTemplate: "classic", CameraBrand: stored}
		if got := watermarkConfig(u)["cameraBrand"]; got != want {
			t.Fatalf("库中 brand=%q: 下发 cameraBrand = %v, want %q", stored, got, want)
		}
	}
}

// 非法品牌必须在写库前被拒绝，返回 400 invalid_camera_brand（错误信息明确到字段）。
func TestUpdateWatermarkConfigRejectsUnknownCameraBrand(t *testing.T) {
	s := &Server{}
	for _, brand := range []string{"Canon", "canon ", "olympus", "hasselblad"} {
		body := `{"cameraBrand":"` + brand + `"}`
		c, w := genderRequest(t, http.MethodPut, "/api/watermarks/config", body)
		s.updateWatermarkConfig(c)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("brand=%q: 状态码 = %d, want 400（body=%s）", brand, w.Code, w.Body.String())
		}
		if code := errorCode(t, w); code != "invalid_camera_brand" {
			t.Fatalf("brand=%q: 错误码 = %q, want invalid_camera_brand", brand, code)
		}
	}
}

// 品牌位样式白名单：logo / logo-text / text 三档合法，空串与其余值（含大小写偏差）一律非法，
// 下发的选项列表顺序与白名单一致，设置页按这个顺序渲染三档切换。
func TestValidCameraBrandMarkWhitelist(t *testing.T) {
	for _, mark := range []string{"logo", "logo-text", "text"} {
		if !validCameraBrandMark(mark) {
			t.Fatalf("validCameraBrandMark(%q) = false, want true", mark)
		}
	}
	for _, mark := range []string{"", "Logo", "LOGO", "logo_text", "logo text", "icon", "unknown"} {
		if validCameraBrandMark(mark) {
			t.Fatalf("validCameraBrandMark(%q) = true, want false（不在枚举白名单内）", mark)
		}
	}
	if len(cameraBrandMarks) != len(cameraBrandMarkOptions) {
		t.Fatalf("样式白名单 %d 项与下发选项 %d 项不一致", len(cameraBrandMarks), len(cameraBrandMarkOptions))
	}
	for i, option := range cameraBrandMarkOptions {
		if option.ID != cameraBrandMarks[i] {
			t.Fatalf("第 %d 项选项 %q 与白名单 %q 顺序不一致", i, option.ID, cameraBrandMarks[i])
		}
		if option.Label == "" || option.Description == "" {
			t.Fatalf("选项 %q 缺少 label / description：%+v", option.ID, option)
		}
	}
}

// 品牌位样式读取时归一化：库里空串 / 脏值都回落到默认的 logo，已知值原样下发。
func TestWatermarkConfigCarriesCameraBrandMark(t *testing.T) {
	if normalizeCameraBrandMark("") != "logo" {
		t.Fatalf("空样式应归一化到 logo，got %q", normalizeCameraBrandMark(""))
	}
	cases := map[string]string{
		"logo":      "logo",
		"logo-text": "logo-text",
		"text":      "text",
		"":          "logo",
		"Logo":      "logo",
		"icon":      "logo",
	}
	for stored, want := range cases {
		u := &model.User{ID: "u1", Username: "tester", WatermarkTemplate: "classic", CameraBrand: "sony", CameraBrandMark: stored}
		cfg := watermarkConfig(u)
		if got := cfg["cameraBrandMark"]; got != want {
			t.Fatalf("库中 mark=%q: 下发 cameraBrandMark = %v, want %q", stored, got, want)
		}
		// 新增字段不能影响既有配置的输出
		if cfg["cameraBrand"] != "sony" || cfg["template"] != "classic" {
			t.Fatalf("mark=%q: 新增字段影响了既有配置：%+v", stored, cfg)
		}
	}
}

// 未知样式必须在写库前被拒绝，返回 400 invalid_camera_brand_mark。
func TestUpdateWatermarkConfigRejectsUnknownCameraBrandMark(t *testing.T) {
	s := &Server{}
	for _, mark := range []string{"", "Logo", "logo_text", "icon"} {
		body := `{"cameraBrandMark":"` + mark + `"}`
		c, w := genderRequest(t, http.MethodPut, "/api/watermarks/config", body)
		s.updateWatermarkConfig(c)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("mark=%q: 状态码 = %d, want 400（body=%s）", mark, w.Code, w.Body.String())
		}
		if code := errorCode(t, w); code != "invalid_camera_brand_mark" {
			t.Fatalf("mark=%q: 错误码 = %q, want invalid_camera_brand_mark", mark, code)
		}
	}
}

// 模版列表接口在既有 templates 之外追加下发相机品牌与品牌位样式选项，
// 前端据此渲染选择器；templates 结构本身保持兼容（仍是数组）。
func TestListWatermarkTemplatesCarriesBrandOptions(t *testing.T) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	s := &Server{}
	s.listWatermarkTemplates(c)

	if w.Code != http.StatusOK {
		t.Fatalf("状态码 = %d, want 200", w.Code)
	}
	var resp struct {
		Templates []struct {
			ID string `json:"id"`
		} `json:"templates"`
		CameraBrands []struct {
			ID    string `json:"id"`
			Label string `json:"label"`
		} `json:"cameraBrands"`
		CameraBrandMarks []struct {
			ID          string `json:"id"`
			Label       string `json:"label"`
			Description string `json:"description"`
		} `json:"cameraBrandMarks"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("响应不是合法 JSON：%v（body=%s）", err, w.Body.String())
	}
	if len(resp.Templates) != wantDesignTemplates+1 {
		t.Fatalf("templates 结构应保持兼容，模版数 = %d, want %d", len(resp.Templates), wantDesignTemplates+1)
	}
	if len(resp.CameraBrands) != len(cameraBrands) {
		t.Fatalf("下发品牌选项 = %d 项, want %d", len(resp.CameraBrands), len(cameraBrands))
	}
	if len(resp.CameraBrandMarks) != len(cameraBrandMarks) {
		t.Fatalf("下发品牌位样式选项 = %d 项, want %d", len(resp.CameraBrandMarks), len(cameraBrandMarks))
	}
	for i, option := range resp.CameraBrandMarks {
		if !validCameraBrandMark(option.ID) {
			t.Fatalf("第 %d 项样式 %q 未通过 validCameraBrandMark", i, option.ID)
		}
		if option.ID != cameraBrandMarks[i] || option.Label == "" || option.Description == "" {
			t.Fatalf("第 %d 项样式选项不完整或顺序不一致：%+v", i, option)
		}
	}
}

// 前端水印组件读的是用户 JSON 里的 cameraBrand / cameraBrandMark 两个字段：
// 作者资料（publicUser）、水印配置（watermarkConfig）都必须把这两个字段原样下发，
// 字段名一旦被改掉或加了 json:"-"，照片角落的 logo 图标就会静默消失。
func TestUserPayloadCarriesCameraBrandMark(t *testing.T) {
	u := &model.User{
		ID: "u1", Username: "tester", DisplayName: "Tester",
		WatermarkTemplate: "classic", WatermarkEnabled: true,
		CameraBrand: "leica", CameraBrandMark: "logo",
	}

	var author map[string]any
	raw, err := json.Marshal(publicUser(u))
	if err != nil {
		t.Fatalf("序列化作者资料失败：%v", err)
	}
	if err := json.Unmarshal(raw, &author); err != nil {
		t.Fatalf("作者资料不是合法 JSON：%v", err)
	}
	if author["cameraBrand"] != "leica" {
		t.Fatalf("作者资料 cameraBrand = %v, want leica", author["cameraBrand"])
	}
	if author["cameraBrandMark"] != "logo" {
		t.Fatalf("作者资料 cameraBrandMark = %v, want logo", author["cameraBrandMark"])
	}

	// 水印配置接口：两个字段与模版、开关并列下发，缺一个前端就取不到品牌/样式
	cfgRaw, err := json.Marshal(watermarkConfig(u))
	if err != nil {
		t.Fatalf("序列化水印配置失败：%v", err)
	}
	var cfg map[string]any
	if err := json.Unmarshal(cfgRaw, &cfg); err != nil {
		t.Fatalf("水印配置不是合法 JSON：%v", err)
	}
	for key, want := range map[string]string{
		"template":        "classic",
		"cameraBrand":     "leica",
		"cameraBrandMark": "logo",
	} {
		if cfg[key] != want {
			t.Fatalf("水印配置 %s = %v, want %q（body=%s）", key, cfg[key], want, cfgRaw)
		}
	}
	if cfg["enabled"] != true {
		t.Fatalf("水印配置 enabled = %v, want true", cfg["enabled"])
	}

	// 三档样式都必须能被前端原样取到；空串按默认 logo 下发，前端 normalizeCameraBrandMark 无需兜底也不会缺字段
	for _, mark := range []string{"logo", "logo-text", "text", ""} {
		want := mark
		if want == "" {
			want = defaultCameraBrandMark
		}
		u2 := *u
		u2.CameraBrandMark = mark
		if got := watermarkConfig(&u2)["cameraBrandMark"]; got != want {
			t.Fatalf("mark=%q: 下发 cameraBrandMark = %v, want %q", mark, got, want)
		}
	}
}

// 模版列表接口必须追加下发内置品牌 logo（cameraBrandLogos）：需求要求的 Canon / Nikon /
// Sony / Fujifilm / Panasonic / Leica 都要有可渲染的 SVG；字段是追加的，老客户端不读它，
// 契约保持兼容。
func TestListWatermarkTemplatesCarriesBrandLogos(t *testing.T) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	s := &Server{}
	s.listWatermarkTemplates(c)

	if w.Code != http.StatusOK {
		t.Fatalf("状态码 = %d, want 200", w.Code)
	}
	var resp struct {
		CameraBrandLogos []struct {
			Brand string `json:"brand"`
			SVG   string `json:"svg"`
		} `json:"cameraBrandLogos"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("响应不是合法 JSON：%v（body=%s）", err, w.Body.String())
	}
	byBrand := map[string]string{}
	for _, logo := range resp.CameraBrandLogos {
		if logo.Brand == "" || logo.SVG == "" {
			t.Fatalf("品牌 logo 项不完整：%+v", logo)
		}
		byBrand[logo.Brand] = logo.SVG
	}
	// 需求点名的品牌必须都有内置 logo，其余内置品牌也随白名单一起下发
	for _, brand := range []string{"canon", "nikon", "sony", "fujifilm", "panasonic", "leica"} {
		svg, ok := byBrand[brand]
		if !ok {
			t.Fatalf("下发列表缺少品牌 %q 的 logo", brand)
		}
		if !strings.Contains(svg, "<") || !strings.Contains(svg, ">") {
			t.Fatalf("品牌 %q 的 logo 不是合法 SVG 片段：%q", brand, svg)
		}
	}
	// 下发项必须与 media 内置品牌白名单一致（不缺不多）
	if len(resp.CameraBrandLogos) != len(media.CameraBrandKeys()) {
		t.Fatalf("下发品牌 logo %d 项, want %d 项", len(resp.CameraBrandLogos), len(media.CameraBrandKeys()))
	}
	// 原有三份选项列表不能被破坏
	var raw struct {
		Templates        []any `json:"templates"`
		CameraBrands     []any `json:"cameraBrands"`
		CameraBrandMarks []any `json:"cameraBrandMarks"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &raw); err != nil {
		t.Fatalf("回包缺少原有字段：%v", err)
	}
	if len(raw.Templates) == 0 || len(raw.CameraBrands) == 0 || len(raw.CameraBrandMarks) == 0 {
		t.Fatalf("原有选项列表为空：templates=%d cameraBrands=%d cameraBrandMarks=%d", len(raw.Templates), len(raw.CameraBrands), len(raw.CameraBrandMarks))
	}
}

// 客户端补充 exif 的白名单必须放行 cameraBrand，但只接受后端内置品牌机器值，
// 大小写偏差 / 未内置品牌一律拒绝，避免任意字符串进库。
func TestParseClientExifCameraBrand(t *testing.T) {
	ok := parseClientExif(`{"cameraBrand":"canon","camera":"Canon EOS R5"}`)
	if ok["cameraBrand"] != "canon" {
		t.Fatalf("cameraBrand = %v, want canon", ok["cameraBrand"])
	}
	if ok["camera"] != "Canon EOS R5" {
		t.Fatalf("camera = %v, want Canon EOS R5（原有白名单不能被破坏）", ok["camera"])
	}
	for _, bad := range []string{"Canon", "CANON", " phaseone", "unknownbrand"} {
		if got := parseClientExif(`{"cameraBrand":"` + bad + `"}`)["cameraBrand"]; got != nil {
			t.Fatalf("cameraBrand=%q 应被拒绝，got %v", bad, got)
		}
	}
}
