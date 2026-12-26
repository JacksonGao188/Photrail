package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"photrail/internal/model"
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

// 读路径：对外返回的用户摘要必须原样带上 gender（male / female / 空串），
// 只抹掉邮箱与密码哈希，否则前端个人主页与名片拿不到性别。
func TestPublicUserKeepsGender(t *testing.T) {
	for _, gender := range []string{"male", "female", ""} {
		u := &model.User{ID: "u1", Username: "tester", Email: "tester@example.com", PasswordHash: "hash", Gender: gender}
		got := publicUser(u)
		if got == nil {
			t.Fatalf("gender=%q: publicUser 返回 nil", gender)
		}
		if got.Gender != gender {
			t.Fatalf("gender=%q: publicUser 的 gender = %q, 不能为空或变体", gender, got.Gender)
		}
		if got.Email != "" || got.PasswordHash != "" {
			t.Fatalf("gender=%q: 公开用户不能带邮箱或密码哈希", gender)
		}
		if u.Email == "" || u.PasswordHash == "" {
			t.Fatalf("gender=%q: publicUser 不能修改原对象", gender)
		}
	}
	if publicUser(nil) != nil {
		t.Fatal("publicUser(nil) 应返回 nil")
	}
}

// 转发到私信的照片快照（聊天卡片）也要带 author.gender，
// 前端 ChatPostCard → Watermark 才能按 男/女 渲染水印署名。
func TestSnapshotFromPostKeepsAuthorGender(t *testing.T) {
	for _, gender := range []string{"male", "female", ""} {
		p := &model.Post{
			ID:   "p1",
			Type: "photo",
			User: &model.User{ID: "u1", Username: "tester", DisplayName: "Tester", Gender: gender},
		}
		snapshot := snapshotFromPost(p)
		if snapshot == nil || snapshot.Author == nil {
			t.Fatalf("gender=%q: snapshot.author 不能为空", gender)
		}
		if snapshot.Author.Gender != gender {
			t.Fatalf("gender=%q: snapshot.author.gender = %q, want %q", gender, snapshot.Author.Gender, gender)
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
