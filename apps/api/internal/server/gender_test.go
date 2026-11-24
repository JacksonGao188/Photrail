package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// 性别落库只允许 male（男）/ female（女）与空串（未设置），
// 其它取值（含大小写变体、中文、空格）一律拒绝，避免脏值写进 users.gender。
func TestValidGender(t *testing.T) {
	cases := []struct {
		in   string
		want bool
	}{
		{"", true},
		{"male", true},
		{"female", true},
		{"MALE", false},
		{"Female", false},
		{" male", false},
		{"男", false},
		{"女", false},
		{"other", false},
	}
	for _, c := range cases {
		if got := validGender(c.in); got != c.want {
			t.Fatalf("validGender(%q) = %v, want %v", c.in, got, c.want)
		}
	}
}

// genderRequest 构造一个带 JSON 请求体与登录用户的测试上下文；
// 非法性别在进入 store 之前就会返回 400，所以这里不需要真实的数据库。
func genderRequest(t *testing.T, method, path, body string) (*gin.Context, *httptest.ResponseRecorder) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(method, path, strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	c.Set(ctxUserID, "11111111-1111-1111-1111-111111111111")
	return c, w
}

func errorCode(t *testing.T, w *httptest.ResponseRecorder) string {
	t.Helper()
	var resp struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("响应不是合法 JSON：%v（body=%s）", err, w.Body.String())
	}
	return resp.Error.Code
}

// PATCH /api/users/me 收到非 male / female 的 gender（含大小写与空格变体）必须 400，
// 且不能被悄悄纠正成合法值。
func TestUpdateProfileRejectsInvalidGender(t *testing.T) {
	s := &Server{}
	for _, gender := range []string{"MALE", "Female", " male", "female ", "男", "女", "other", "unknown"} {
		body := `{"gender":"` + gender + `"}`
		c, w := genderRequest(t, http.MethodPatch, "/api/users/me", body)
		s.updateProfile(c)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("gender=%q: 状态码 = %d, want 400（body=%s）", gender, w.Code, w.Body.String())
		}
		if code := errorCode(t, w); code != "invalid_gender" {
			t.Fatalf("gender=%q: 错误码 = %q, want invalid_gender", gender, code)
		}
	}
}

// 注册接口同样只接受 male / female / 空串。
func TestRegisterRejectsInvalidGender(t *testing.T) {
	s := &Server{}
	for _, gender := range []string{"MALE", "男", "other"} {
		body := `{"email":"tester@example.com","username":"tester","password":"secret123","gender":"` + gender + `"}`
		c, w := genderRequest(t, http.MethodPost, "/api/auth/register", body)
		s.register(c)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("gender=%q: 状态码 = %d, want 400（body=%s）", gender, w.Code, w.Body.String())
		}
		if code := errorCode(t, w); code != "invalid_gender" {
			t.Fatalf("gender=%q: 错误码 = %q, want invalid_gender", gender, code)
		}
	}
}
