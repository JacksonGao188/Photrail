package server

import "testing"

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
