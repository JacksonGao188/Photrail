package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"trailog/internal/model"
)

// 模版列表接口至少下发 4 套可选模版（外加「不添加水印」），
// 每套模版的版式（layout）互不相同，前端才能渲染出风格差异明显的预览。
func TestListWatermarkTemplatesHasFourDistinctLayouts(t *testing.T) {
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
			Layout      string `json:"layout"`
			Accent      string `json:"accent"`
		} `json:"templates"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("响应不是合法 JSON：%v（body=%s）", err, w.Body.String())
	}

	selectable := 0
	layouts := map[string]bool{}
	ids := map[string]bool{}
	for _, tpl := range resp.Templates {
		if tpl.ID == "" || tpl.Name == "" || tpl.Layout == "" || tpl.Accent == "" {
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
	if selectable < 4 {
		t.Fatalf("可选水印模版 = %d 套, want >= 4", selectable)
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
