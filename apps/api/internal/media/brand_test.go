package media

import (
	"strings"
	"testing"
)

// 需求内置品牌（Canon、Nikon、Sony、Fujifilm、Panasonic、Leica 等）都必须能识别，
// 且大小写 / 空白 / 公司后缀噪音词的常见写法都要命中。
func TestCameraBrandKeyBuiltins(t *testing.T) {
	cases := []struct{ makeVal, modelVal, want string }{
		{"Canon", "", "canon"},
		{"Canon", "EOS R5", "canon"},
		{"Canon Canada", "", "canon"},
		{"NIKON", "", "nikon"},
		{"NIKON CORPORATION", "", "nikon"},
		{"Sony", "ILCE-7M4", "sony"},
		{"SONY", "", "sony"},
		{"SONY CORPORATION", "", "sony"},
		{"FUJIFILM", "X100V", "fujifilm"},
		{"Panasonic", "DC-S5M2", "panasonic"},
		{"Leica", "Q3", "leica"},
		{"DJI", "Mavic 3 Pro", "dji"},
		{"Hasselblad", "X2D 100C", "hasselblad"},
		{"OLYMPUS", "E-M1 Mark III", "olympus"},
		{"OM Digital Solutions", "", "olympus"},
		{"RICOH IMAGING", "GR III", "ricoh"},
		{"PENTAX", "K-3 Mark III", "pentax"},
		{"GoPro", "HERO12", "gopro"},
		{"Apple", "iPhone 15 Pro", "apple"},
		{" Canon ", "", "canon"},   // 空白归一化
		{"  canon  ", "", "canon"}, // 大小写 + 空白
	}
	for _, tc := range cases {
		if got := CameraBrandKey(tc.makeVal, tc.modelVal); got != tc.want {
			t.Fatalf("CameraBrandKey(%q, %q) = %q, want %q", tc.makeVal, tc.modelVal, got, tc.want)
		}
	}
}

// Make 缺失时用 Model 兜底：部分相机的 Make 字段为空或非标准写法。
func TestCameraBrandKeyFromModelFallback(t *testing.T) {
	cases := []struct{ makeVal, modelVal, want string }{
		{"", "iPhone 15 Pro", "apple"},
		{"", "ILCE-7CM2", "sony"},
		{"", "α7 IV", "sony"},
		{"", "A7 IV", "sony"},
		{"", "Mavic 3 Pro", "dji"},
	}
	for _, tc := range cases {
		if got := CameraBrandKey(tc.makeVal, tc.modelVal); got != tc.want {
			t.Fatalf("CameraBrandKey(%q, %q) = %q, want %q", tc.makeVal, tc.modelVal, got, tc.want)
		}
	}
}

// 优雅降级：无品牌信息、未内置品牌、子串误判都不能命中——
// 调用方不叠加 logo、不影响原水印生成。
func TestCameraBrandKeyDegradesGracefully(t *testing.T) {
	cases := []struct{ makeVal, modelVal string }{
		{"", ""},                  // 无品牌信息
		{"SomeCamera", "XYZ-100"}, // 未内置品牌
		{"Phase One", "IQ4"},      // 未内置品牌
		{"canonite", ""},          // 子串误判：别名 + 单词边界才命中
		{"", "HUAWEI P60"},        // Make 缺失且 Model 不是已知品牌形态
	}
	for _, tc := range cases {
		if got := CameraBrandKey(tc.makeVal, tc.modelVal); got != "" {
			t.Fatalf("CameraBrandKey(%q, %q) = %q, want 空串", tc.makeVal, tc.modelVal, got)
		}
	}
}

// 内置 logo 资源完整性：每个品牌都有非空 SVG 片段（引号成对、标签闭合、无脚本），
// 且每个别名表机器值都能取到 logo（registry 自洽）。
func TestCameraBrandLogoRegistry(t *testing.T) {
	for _, key := range CameraBrandKeys() {
		svg := CameraBrandLogo(key)
		if svg == "" {
			t.Fatalf("品牌 %q 没有内置 logo", key)
		}
		if !strings.HasPrefix(svg, "<path") && !strings.HasPrefix(svg, "<circle") {
			t.Fatalf("品牌 %q 的 logo 应以 SVG 形状标签开头，got %.40q", key, svg)
		}
		if strings.Count(svg, "\"")%2 != 0 {
			t.Fatalf("品牌 %q 的 logo 引号不成对（属性残缺）：%q", key, svg)
		}
		if strings.Count(svg, "<") != strings.Count(svg, ">") {
			t.Fatalf("品牌 %q 的 SVG 标签未闭合：%q", key, svg)
		}
		lower := strings.ToLower(svg)
		if strings.Contains(lower, "<script") || strings.Contains(lower, "onerror") {
			t.Fatalf("品牌 %q 的 logo 不应包含脚本内容：%q", key, svg)
		}
	}
	// 别名表的值（机器值）都必须有 logo，registry 才自洽
	for _, machineKey := range cameraBrandAliases {
		if CameraBrandLogo(machineKey) == "" {
			t.Fatalf("别名表机器值 %q 没有对应的内置 logo", machineKey)
		}
	}}
